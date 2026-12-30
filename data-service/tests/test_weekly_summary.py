import importlib.util
import random
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from notifications import weekly_summary as ws
from notifications.rules import NotificationRules

NOW = datetime(2026, 3, 2, 12, 0, tzinfo=timezone.utc)
ON = NotificationRules({'weekly_summary': {'enabled': True}})


def _backend_uptime():
    path = Path(__file__).resolve().parents[2] / 'backend' / 'api' / 'uptime.py'
    if not path.exists():
        pytest.skip('backend sources are not available')
    spec = importlib.util.spec_from_file_location('backend_uptime', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_uptime_matches_the_backend():
    backend = _backend_uptime()
    rng = random.Random(1)
    for _ in range(300):
        slots = [s for s in range(60) if rng.random() < 0.7]
        any_slots = set(slots) | {s for s in range(60) if rng.random() < 0.3}
        args = (rng.randrange(2000), rng.randrange(2000, 6000), 100, set(slots), any_slots,
                rng.choice([None, rng.randrange(60)]))
        assert ws.count_slots(*args) == backend.count_slots(*args)
    for minutes in (None, 1, 2, 5, 15, 60):
        assert ws.slot_seconds_for(minutes) == backend.slot_seconds_for(minutes)


class _SqliteCursor:
    """Runs the summary queries on SQLite; only the slot expression differs."""

    def __init__(self, db):
        self.cursor = db.cursor()

    def execute(self, sql, params=()):
        sql = re.sub(
            r"FLOOR\(EXTRACT\(EPOCH FROM recorded_at\) / (\d+)\)::bigint",
            r"CAST(strftime('%s', recorded_at) AS INTEGER) / \1",
            sql,
        ).replace('%s,', '?,').replace('= %s', '= ?').replace('< %s', '< ?')
        self.cursor.execute(sql, [p.isoformat(' ') if isinstance(p, datetime) else p for p in params])

    def _row(self, row):
        return tuple(
            datetime.fromisoformat(v) if isinstance(v, str) and v[:4] == '2026' else v for v in row
        )

    def fetchone(self):
        row = self.cursor.fetchone()
        return row and self._row(row)

    def fetchall(self):
        return [self._row(r) for r in self.cursor.fetchall()]


@pytest.fixture
def cursor():
    db = sqlite3.connect(':memory:')
    db.executescript("""
        CREATE TABLE collector_settings (id, polling_interval_minutes, metrics_retention_days,
                                         energy_rate, energy_currency, energy_second_rate_enabled,
                                         energy_second_rate, energy_second_rate_start, energy_second_rate_end);
        INSERT INTO collector_settings VALUES (1, 2, 90, 0.2, 'EUR', 0, 0.1, '23:00', '07:00');
        CREATE TABLE devices (id, name, created_at, is_active);
        CREATE TABLE device_mining_stats (device_id, recorded_at, hashrate_ghs, best_difficulty);
        CREATE TABLE device_hardware_stats (device_id, recorded_at, power_watts);
        CREATE TABLE pool_stats (recorded_at);
    """)
    created = (NOW - timedelta(days=30)).isoformat(' ')
    db.execute('INSERT INTO devices VALUES (1, ?, ?, TRUE)', ('alpha', created))
    db.execute('INSERT INTO devices VALUES (2, ?, ?, TRUE)', ('<new>', created))
    at = NOW - timedelta(days=7)
    while at < NOW:
        db.execute('INSERT INTO device_mining_stats VALUES (1, ?, 1200, 5000000)', (at.isoformat(' '),))
        db.execute('INSERT INTO device_hardware_stats VALUES (1, ?, 100)', (at.isoformat(' '),))
        at += timedelta(minutes=5)
    return _SqliteCursor(db)


def test_summary_values_and_message(cursor):
    summary = ws.collect_summary(cursor, NOW)

    assert summary['uptime_percent'] == 100.0
    assert summary['hashrate_ghs'] == pytest.approx(1200)
    assert summary['energy_kwh'] == pytest.approx(16.8)
    assert summary['energy_cost'] == pytest.approx(3.36)
    text = ws.format_summary(summary)
    assert 'Average hashrate: 1.20 TH/s' in text
    assert 'Best share: 5.00 M' in text
    assert 'Energy: 16.80 kWh, cost 3.36 EUR' in text
    assert '- alpha: 100.0%' in text
    assert '- <new>: —' in text


class _State:
    def __init__(self, sent=''):
        self.sent = sent

    def set(self, cursor, previous, value):
        if previous != self.sent:
            return False
        self.sent = value
        return True


def _send(state, *, now=NOW, rules=ON, preferences=None, telegram=None, delivered=True):
    telegram = telegram or MagicMock(enabled=True)
    telegram.send_message.return_value = delivered
    summary = {
        'devices': [('a<b', 99.0)], 'uptime_percent': 99.0, 'hashrate_ghs': 1.0, 'best_share': None,
        'energy_kwh': None, 'energy_cost': None, 'currency': 'EUR', 'without_power': 0,
    }
    off = MagicMock(enabled=False)
    with patch.object(ws.psycopg2, 'connect'), \
            patch.object(ws, '_last_sent', lambda c: state.sent), \
            patch.object(ws, '_set_last_sent', state.set), \
            patch.object(ws, 'collect_summary', return_value=summary):
        return ws.send_weekly_summary_if_due(
            'postgresql://unused', rules=rules, preferences=preferences or {},
            telegram=telegram, discord=off, push=off, now=now,
        ), telegram


def test_off_by_default():
    sent, telegram = _send(_State(), rules=NotificationRules())
    assert sent is False
    telegram.send_message.assert_not_called()


def test_once_per_week_across_restarts():
    state = _State()
    sent, telegram = _send(state)
    assert sent is True
    assert 'a&lt;b' in telegram.send_message.call_args[0][0]

    assert _send(state, now=NOW + timedelta(days=6, hours=23))[0] is False
    assert _send(state, now=NOW + timedelta(days=7))[0] is True


def test_failed_delivery_is_retried():
    state = _State()
    assert _send(state, delivered=False)[0] is False
    assert state.sent == ''


def test_no_channel_does_not_use_up_the_week():
    state = _State()
    assert _send(state, telegram=MagicMock(enabled=False))[0] is False
    assert state.sent == ''


def test_quiet_hours_postpone():
    state = _State()
    quiet = {'quiet_hours_enabled': True, 'quiet_hours_start': '00:00', 'quiet_hours_end': '23:59'}
    with patch.object(ws, 'in_quiet_hours', return_value=True):
        assert _send(state, preferences=quiet)[0] is False
    assert state.sent == ''


def test_cost_uses_both_prices(cursor):
    single = ws.collect_summary(cursor, NOW)
    cursor.execute('UPDATE collector_settings SET energy_second_rate_enabled = 1', ())
    both = ws.collect_summary(cursor, NOW)
    assert both['energy_kwh'] == single['energy_kwh']
    assert both['energy_cost'] == pytest.approx(single['energy_kwh'] * (0.2 * 16 + 0.1 * 8) / 24)

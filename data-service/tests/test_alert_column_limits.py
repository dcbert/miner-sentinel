"""alert_events rows must fit the column sizes; SQLite does not enforce them."""
import ast
import json
import sqlite3
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from notifications.emitter import emit_alert, fingerprint_for, resolve_open_alerts
from notifications.health_checks import check_pool_staleness
from notifications.rules import NotificationRules
from psycopg2.extras import Json

MODELS = Path(__file__).resolve().parents[2] / 'backend' / 'api' / 'models.py'

LONG_POOL_ERROR = (
    "HTTPSConnectionPool(host='very-long-pool-hostname.example.org', port=443): Max retries exceeded "
    'with url: /api/client/worker/statistics (Caused by SSLError(SSLCertVerificationError()))'
)
LONG_COLLECTOR_ERROR = f'pool: {LONG_POOL_ERROR}; bitaxe: connection refused'


def _column_limits():
    tree = ast.parse(MODELS.read_text())
    model = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == 'AlertEvent')
    limits = {}
    for node in model.body:
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            for kw in node.value.keywords:
                if kw.arg == 'max_length':
                    limits[node.targets[0].id] = kw.value.value
    return limits


LIMITS = _column_limits()


class _Cursor:
    def __init__(self, db):
        self.cursor = db.cursor()

    def execute(self, sql, params=()):
        returning = 'RETURNING id' in sql
        sql = sql.replace('RETURNING id', '').replace('%s', '?')
        self.cursor.execute(sql, params)
        self.inserted = self.cursor.lastrowid if returning else None

    def fetchone(self):
        if self.inserted is not None:
            return (self.inserted,)
        return self.cursor.fetchone()

    @property
    def rowcount(self):
        return self.cursor.rowcount

    def close(self):
        pass


class _Connection:
    def __init__(self, db):
        self.db = db

    def cursor(self):
        return _Cursor(self.db)

    def commit(self):
        self.db.commit()

    def close(self):
        pass


@pytest.fixture
def db():
    sqlite3.register_adapter(Json, lambda j: json.dumps(j.adapted))
    sqlite3.register_adapter(datetime, datetime.isoformat)
    sqlite3.register_converter('timestamp', lambda b: datetime.fromisoformat(b.decode()))
    conn = sqlite3.connect(':memory:', detect_types=sqlite3.PARSE_DECLTYPES)
    conn.executescript(
        """
        CREATE TABLE devices (id INTEGER PRIMARY KEY, make TEXT, device_id TEXT);
        CREATE TABLE pool_stats (pool_type TEXT, recorded_at timestamp);
        CREATE TABLE alert_events (
            id INTEGER PRIMARY KEY, event_type TEXT, severity TEXT, device_id INTEGER,
            device_make TEXT, device_key TEXT, device_name TEXT, message TEXT, payload TEXT,
            fingerprint TEXT, created_at timestamp, acknowledged_at timestamp,
            resolved_at timestamp, muted_until timestamp, last_notified_at timestamp
        );
        """
    )
    with patch('psycopg2.connect', return_value=_Connection(conn)):
        yield conn


def _rows(db, columns='*'):
    db.row_factory = sqlite3.Row
    return db.execute(f'SELECT {columns} FROM alert_events ORDER BY id').fetchall()


def _assert_fits(db):
    rows = _rows(db)
    assert rows
    for row in rows:
        for column, limit in LIMITS.items():
            assert len(row[column]) <= limit, f'{column} is longer than {limit}'


def _emit(event_key, **kwargs):
    return emit_alert(
        database_url='postgresql://x',
        event_key=event_key,
        method_name='send',
        telegram=MagicMock(),
        discord=MagicMock(),
        rules=NotificationRules({}),
        **kwargs,
    )


def _collector_down(error):
    return _emit('collector_down', args=(error,), message=f'Collector cycle failed: {error}')


def _pool_check(failed, error=''):
    check_pool_staleness(
        database_url='postgresql://x',
        telegram=MagicMock(),
        discord=MagicMock(),
        rules=NotificationRules({}),
        pool_type='publicpool',
        force_failure=failed,
        error_message=error,
    )


def test_limits_are_read_from_the_model():
    assert LIMITS == {
        'event_type': 64, 'severity': 16, 'device_make': 32,
        'device_key': 64, 'device_name': 100, 'fingerprint': 191,
    }


def test_long_pool_error_fits_and_names_no_device(db):
    _pool_check(failed=True, error=LONG_POOL_ERROR)
    _assert_fits(db)
    row = _rows(db)[0]
    assert (row['device_key'], row['device_name'], row['fingerprint']) == ('', '', 'pool_down')
    assert json.loads(row['payload'])['error'] == LONG_POOL_ERROR


def test_long_collector_error_fits_and_names_no_device(db):
    _collector_down(LONG_COLLECTOR_ERROR)
    _assert_fits(db)
    row = _rows(db)[0]
    assert (row['device_key'], row['device_name'], row['fingerprint']) == ('', '', 'collector_down')
    assert LONG_COLLECTOR_ERROR in row['message']


def test_changing_collector_error_stays_one_alert_and_resolves(db):
    first = _collector_down(LONG_COLLECTOR_ERROR)
    assert _collector_down('pool: timed out') == first
    assert resolve_open_alerts('postgresql://x', 'collector_down') == 1


def test_recovered_pool_resolves_the_alert(db):
    _pool_check(failed=True, error=LONG_POOL_ERROR)
    db.execute('INSERT INTO pool_stats VALUES (?, ?)', ('publicpool', datetime.now().astimezone()))
    _pool_check(failed=False)
    assert _rows(db)[0]['resolved_at'] is not None


def test_resolve_closes_fleet_rows_saved_with_the_old_fingerprint(db):
    db.executemany(
        'INSERT INTO alert_events (event_type, fingerprint) VALUES (?, ?)',
        [
            ('pool_down', 'pool_down::publicpool'),
            ('collector_down', 'collector_down::boom'),
            ('device_offline', 'device_offline:bitaxe:a'),
        ],
    )
    assert resolve_open_alerts('postgresql://x', 'pool_down') == 1
    assert [r['resolved_at'] is None for r in _rows(db)] == [False, True, True]


def test_oversized_device_values_are_cut_and_stay_distinct(db):
    long_id = 'x' * 300
    ids = [long_id + 'a', long_id + 'b']
    for device_id in ids:
        _emit('e' * 80, device_make='m' * 40, device_id=device_id, device_name='n' * 200)
    _assert_fits(db)
    assert len({r['fingerprint'] for r in _rows(db)}) == 2
    assert resolve_open_alerts('postgresql://x', 'e' * 80, 'm' * 40, ids[0]) == 1
    assert [r['resolved_at'] is None for r in _rows(db)] == [False, True]


def test_long_fingerprint_is_stable():
    long_id = 'x' * 300
    assert fingerprint_for('device_offline', 'bitaxe', long_id) == fingerprint_for('device_offline', 'bitaxe', long_id)
    assert len(fingerprint_for('device_offline', 'bitaxe', long_id)) == LIMITS['fingerprint']

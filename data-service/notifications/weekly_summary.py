"""
Optional weekly message: hashrate, uptime, best share and energy cost.

last_sent_at lives in collector_settings.notification_rules, so a restart does
not send the message again.
"""
from __future__ import annotations

import html
import logging
import math
from datetime import datetime, timedelta, timezone

import psycopg2

from notifications.emitter import in_quiet_hours

logger = logging.getLogger(__name__)

PERIOD = timedelta(days=7)
MIN_SLOT_SECONDS = 600
RECENT_POOL = timedelta(hours=24)
MAX_DEVICE_LINES = 15
# With these two limits the message stays under Discord's 2000 characters
MAX_NAME_LENGTH = 40


# slot_seconds_for and count_slots are copies of backend/api/uptime.py
def slot_seconds_for(polling_interval_minutes) -> int:
    return max(MIN_SLOT_SECONDS, 2 * int(polling_interval_minutes or 2) * 60)


def count_slots(start, end, slot_seconds, answered, silent_elsewhere, witness_since):
    first = math.ceil(start / slot_seconds)
    stop = math.floor(end / slot_seconds)
    hits = expected = excluded = 0
    for slot in range(first, stop):
        if slot in answered:
            hits += 1
        elif witness_since is not None and slot >= witness_since and slot not in silent_elsewhere:
            excluded += 1
            continue
        expected += 1
    percent = math.floor(hits * 1000 / expected) / 10 if expected else None
    return {
        'uptime_percent': percent,
        'answered_slots': hits,
        'expected_slots': expected,
        'excluded_slots': excluded,
    }


# Copy of backend/api/tariff.py
def average_rate(rate, second_enabled, second_rate, start, end) -> float:
    rate = float(rate)
    if not second_enabled:
        return rate
    minutes = [int(text[:2]) * 60 + int(text[3:5]) for text in (start, end)]
    share = (minutes[1] - minutes[0]) % 1440 / 1440
    return rate * (1 - share) + float(second_rate) * share


def _slot_rows(cursor, table, key, slot, since, until):
    cursor.execute(
        f'SELECT DISTINCT {key}, FLOOR(EXTRACT(EPOCH FROM recorded_at) / {int(slot)})::bigint '
        f'FROM {table} WHERE recorded_at >= %s AND recorded_at < %s',
        (since, until),
    )
    return cursor.fetchall()


def collect_summary(cursor, now: datetime) -> dict:
    cursor.execute(
        'SELECT polling_interval_minutes, metrics_retention_days, energy_rate, energy_currency, '
        'energy_second_rate_enabled, energy_second_rate, energy_second_rate_start, energy_second_rate_end '
        'FROM collector_settings WHERE id = 1'
    )
    interval, retention_days, rate, currency, *second = cursor.fetchone()
    rate = average_rate(rate, *second)
    slot = slot_seconds_for(interval)
    since = now - PERIOD
    if retention_days and retention_days > 0:
        since = max(since, now - timedelta(days=retention_days))

    cursor.execute('SELECT id, name, created_at FROM devices WHERE is_active = TRUE ORDER BY name')
    devices = cursor.fetchall()
    samples = {}
    for pk, number in _slot_rows(cursor, 'device_mining_stats', 'device_id', slot, since, now):
        samples.setdefault(pk, set()).add(int(number))
    pool = {int(n) for _, n in _slot_rows(cursor, 'pool_stats', '1', slot, since, now)}
    any_sample = pool.union(*samples.values())
    witnesses = {pk: min(samples[pk]) for pk, _, _ in devices if pk in samples}
    recent = int((now - RECENT_POOL).timestamp() // slot)
    pool_since = min(pool) if pool and max(pool) >= recent else None

    cursor.execute(
        'SELECT device_id, AVG(hashrate_ghs), MAX(best_difficulty) FROM device_mining_stats '
        'WHERE recorded_at >= %s AND recorded_at < %s GROUP BY device_id',
        (since, now),
    )
    mining = {row[0]: row[1:] for row in cursor.fetchall()}
    cursor.execute(
        'SELECT device_id, AVG(NULLIF(power_watts, 0)) FROM device_hardware_stats '
        'WHERE recorded_at >= %s AND recorded_at < %s GROUP BY device_id',
        (since, now),
    )
    power = dict(cursor.fetchall())

    lines = []
    answered = expected = 0
    hashrate = kwh = None
    best = None
    without_power = 0
    for pk, name, created_at in devices:
        cursor.execute(
            'SELECT recorded_at FROM device_mining_stats WHERE device_id = %s '
            'ORDER BY recorded_at LIMIT 1',
            (pk,),
        )
        row = cursor.fetchone()
        if not row:
            lines.append((name, None))
            continue
        others = [s for other, s in witnesses.items() if other != pk]
        if pool_since is not None:
            others.append(pool_since)
        counts = count_slots(
            max(since, row[0], created_at).timestamp(),
            now.timestamp(),
            slot,
            samples.get(pk, set()),
            any_sample,
            min(others) if others else None,
        )
        lines.append((name, counts['uptime_percent']))
        answered += counts['answered_slots']
        expected += counts['expected_slots']

        avg_ghs, best_share = mining.get(pk, (None, None))
        if best_share:
            best = max(best or 0, best_share)
        if counts['expected_slots']:
            share = counts['answered_slots'] / counts['expected_slots']
            hashrate = (hashrate or 0) + (avg_ghs or 0) * share
        if counts['answered_slots']:
            if power.get(pk):
                hours = counts['answered_slots'] * slot / 3600
                kwh = (kwh or 0) + power[pk] / 1000 * hours
            else:
                without_power += 1

    return {
        'devices': lines,
        'uptime_percent': math.floor(answered * 1000 / expected) / 10 if expected else None,
        'hashrate_ghs': hashrate,
        'best_share': best,
        'energy_kwh': kwh,
        'energy_cost': None if kwh is None else kwh * float(rate),
        'currency': currency,
        'without_power': without_power,
    }


def _si(value, units) -> str:
    index = 0
    while value >= 1000 and index < len(units) - 1:
        value /= 1000
        index += 1
    return f'{value:.2f} {units[index]}'.rstrip()


def _short(name: str) -> str:
    return name if len(name) <= MAX_NAME_LENGTH else name[:MAX_NAME_LENGTH - 1] + '…'


def format_summary(summary: dict) -> str:
    def percent(value):
        return '—' if value is None else f'{value:.1f}%'

    hashrate = summary['hashrate_ghs']
    best = summary['best_share']
    kwh = summary['energy_kwh']
    energy = '—' if kwh is None else f"{kwh:.2f} kWh, cost {summary['energy_cost']:.2f} {summary['currency']}"
    if summary['without_power']:
        energy += f" (without {summary['without_power']} miner(s) that report no power)"

    text = [
        'Last 7 days',
        f"Average hashrate: {'—' if hashrate is None else _si(hashrate, ['GH/s', 'TH/s', 'PH/s'])}",
        f"Best share: {'—' if best is None else _si(best, ['', 'K', 'M', 'G', 'T', 'P'])}",
        f'Energy: {energy}',
        f"Uptime: {percent(summary['uptime_percent'])}",
    ]
    devices = summary['devices']
    text += [f'- {_short(name)}: {percent(value)}' for name, value in devices[:MAX_DEVICE_LINES]]
    if len(devices) > MAX_DEVICE_LINES:
        text.append(f'- and {len(devices) - MAX_DEVICE_LINES} more')
    return '\n'.join(text)


def _last_sent(cursor) -> str:
    cursor.execute(
        "SELECT notification_rules->'weekly_summary'->>'last_sent_at' "
        'FROM collector_settings WHERE id = 1'
    )
    row = cursor.fetchone()
    return (row and row[0]) or ''


def _set_last_sent(cursor, previous: str, value: str) -> bool:
    cursor.execute(
        """
        UPDATE collector_settings
        SET notification_rules = jsonb_set(
            COALESCE(notification_rules, '{}'::jsonb),
            '{weekly_summary}',
            COALESCE(notification_rules->'weekly_summary', '{}'::jsonb)
                || jsonb_build_object('last_sent_at', %s::text)
        )
        WHERE id = 1
          AND COALESCE(notification_rules->'weekly_summary'->>'last_sent_at', '') = %s
        """,
        (value, previous),
    )
    return cursor.rowcount == 1


def _is_due(last_sent: str, now: datetime) -> bool:
    try:
        sent = datetime.fromisoformat(last_sent)
    except ValueError:
        return True
    # abs: a clock that was far ahead once must not stop the summary for good
    return abs(now - sent) >= PERIOD


def _deliver(message: str, telegram, discord, push) -> bool:
    title = 'MinerSentinel weekly summary'
    sends = []
    if getattr(telegram, 'enabled', False):
        sends.append(lambda: telegram.send_message(f'<b>{title}</b>\n{html.escape(message)}'))
    if getattr(discord, 'enabled', False):
        sends.append(lambda: discord.send_message(f'**{title}**\n{message}'))
    if getattr(push, 'enabled', False):
        sends.append(lambda: push.deliver(
            title=title, message=message, severity='info', event_key='weekly_summary',
        ))
    results = []
    for send in sends:
        try:
            results.append(send())
        except Exception as e:
            logger.error(f'Weekly summary delivery failed: {e}')
    return any(results)


def send_weekly_summary_if_due(
    database_url: str,
    *,
    rules,
    preferences: dict,
    telegram,
    discord,
    push,
    now: datetime | None = None,
) -> bool:
    if not rules.enabled('weekly_summary'):
        return False
    if not any(getattr(c, 'enabled', False) for c in (telegram, discord, push)):
        return False
    # Quiet hours hold it back until a later tick
    if in_quiet_hours(preferences):
        return False

    now = now or datetime.now(timezone.utc)
    try:
        conn = psycopg2.connect(database_url)
        conn.autocommit = True
        try:
            cursor = conn.cursor()
            previous = _last_sent(cursor)
            if not _is_due(previous, now):
                return False
            summary = collect_summary(cursor, now)
            if summary['uptime_percent'] is None:
                return False
            # Claimed before sending: a crash loses one summary instead of repeating it
            if not _set_last_sent(cursor, previous, now.isoformat()):
                return False
            if _deliver(format_summary(summary), telegram, discord, push):
                return True
            _set_last_sent(cursor, now.isoformat(), previous)
            return False
        finally:
            conn.close()
    except Exception as e:
        logger.error(f'Weekly summary failed: {e}', exc_info=True)
        return False

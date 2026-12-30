"""
Uptime from poll history: answered time slots / expected time slots.

A failed poll stores no row (only devices.error_message), so a gap is all there
is. The definition and its limits are in docs/guide/dashboards.md.

The data service builds its weekly summary with a copy of slot_seconds_for and
count_slots (notifications/weekly_summary.py); a data-service test keeps them
equal. Keep this module importable without Django.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

WINDOWS = {'24h': 24, '7d': 24 * 7, '30d': 24 * 30}
MIN_SLOT_SECONDS = 600
RECENT_POOL = timedelta(hours=24)


def slot_seconds_for(polling_interval_minutes) -> int:
    # Wide enough that a slow poll cycle or a skipped run is not an outage
    return max(MIN_SLOT_SECONDS, 2 * int(polling_interval_minutes or 2) * 60)


def count_slots(start, end, slot_seconds, answered, silent_elsewhere, witness_since):
    """
    Count whole slots between two epoch timestamps.

    ``answered``: slot numbers with a sample of this device.
    ``silent_elsewhere``: slot numbers with a sample of any device or pool.
    ``witness_since``: first slot in which another watched source could prove
    that the collector was running, or None when there is no such source.
    """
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
    # Rounded down so that one missed slot never shows as 100%
    percent = math.floor(hits * 1000 / expected) / 10 if expected else None
    return {
        'uptime_percent': percent,
        'answered_slots': hits,
        'expected_slots': expected,
        'excluded_slots': excluded,
    }


def _slot_rows(table, key, slot_seconds, since, until):
    from django.db import connection

    if connection.vendor == 'sqlite':
        bucket = f"CAST(strftime('%%s', recorded_at) AS INTEGER) / {int(slot_seconds)}"
    else:
        bucket = f'FLOOR(EXTRACT(EPOCH FROM recorded_at) / {int(slot_seconds)})::bigint'
    adapt = connection.ops.adapt_datetimefield_value
    with connection.cursor() as cursor:
        cursor.execute(
            f'SELECT DISTINCT {key}, {bucket} FROM {table} '
            'WHERE recorded_at >= %s AND recorded_at < %s',
            [adapt(since), adapt(until)],
        )
        return cursor.fetchall()


def fleet_uptime(now: datetime | None = None, make: str = '', device_id: str = '') -> dict:
    from .models import CollectorSettings, Device, DeviceMiningStats

    now = now or datetime.now(timezone.utc)
    settings = CollectorSettings.get_settings()
    slot = slot_seconds_for(settings.polling_interval_minutes)
    since = now - timedelta(hours=max(WINDOWS.values()))
    if settings.metrics_retention_days > 0:
        since = max(since, now - timedelta(days=settings.metrics_retention_days))

    devices = list(Device.objects.all().order_by('name'))
    samples = {}
    for pk, number in _slot_rows('device_mining_stats', 'device_id', slot, since, now):
        samples.setdefault(pk, set()).add(int(number))
    pool = {int(n) for _, n in _slot_rows('pool_stats', '1', slot, since, now)}
    any_sample = pool.union(*samples.values())

    witnesses = {d.pk: min(samples[d.pk]) for d in devices if d.is_active and d.pk in samples}
    recent = int((now - RECENT_POOL).timestamp() // slot)
    pool_since = min(pool) if pool and max(pool) >= recent else None

    results = []
    for device in devices:
        if (make and device.make != make) or (device_id and device.device_id != device_id):
            continue
        first = (
            DeviceMiningStats.objects.filter(device=device)
            .order_by('recorded_at')
            .values_list('recorded_at', flat=True)
            .first()
        )
        others = [s for pk, s in witnesses.items() if pk != device.pk]
        if pool_since is not None:
            others.append(pool_since)
        windows = {}
        for label, hours in WINDOWS.items():
            # A disabled device is not polled, and when it was disabled is not stored
            if first is None or not device.is_active:
                windows[label] = {
                    'uptime_percent': None,
                    'answered_slots': 0,
                    'expected_slots': 0,
                    'excluded_slots': 0,
                }
                continue
            start = max(since, now - timedelta(hours=hours), first, device.created_at)
            windows[label] = count_slots(
                start.timestamp(),
                now.timestamp(),
                slot,
                samples.get(device.pk, set()),
                any_sample,
                min(others) if others else None,
            )
        results.append({
            'make': device.make,
            'device_id': device.device_id,
            'name': device.name,
            'is_active': device.is_active,
            'windows': windows,
        })

    return {'generated_at': now.isoformat(), 'slot_minutes': slot // 60, 'devices': results}

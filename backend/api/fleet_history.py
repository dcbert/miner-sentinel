"""
What each miner did in a time range, in slots of at least 10 minutes: lost hashrate, pool
comparison and energy. docs/guide/metrics.md describes the numbers.
"""
import math
from bisect import bisect_right
from dataclasses import replace
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from statistics import median
from zoneinfo import ZoneInfo

from django.db.models import Avg, Exists, Max, Min, OuterRef, Q
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .chart_buckets import HOUR, EpochBucket
from .models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
    PoolStats,
)
from .pool_hosts import stratum_matches_pool
from .tariff import in_period, minute_of_day
from .time_window import parse_time_window
from .uptime import RECENT_POOL, slot_seconds_for

DAY = 24 * HOUR
USUAL_DAYS = 30
MIN_USUAL_DAYS = 3
MIN_POOL_SECONDS = 22 * HOUR
# About a day of slots, over which the polling interval is estimated
SLOTS_PER_BLOCK = 144
MAX_REACH = 12
# A period with less than this share of readings is not compared
MIN_COMPARED_PERCENT = 90


def _round(value, digits=2):
    return None if value is None else round(value, digits)


def zone_from(params):
    """Time zone of the browser, so that a day in the grid is the owner's day."""
    try:
        return ZoneInfo(params.get('tz') or 'UTC')
    except (ValueError, OSError, KeyError):
        return ZoneInfo('UTC')


def time_cells(start, end, zone, slot=0):
    """
    (unit, start of each cell in unix seconds): hours up to 2 days, days up to 31, then weeks.
    A cell in hours is never shorter than a slot.
    """
    span = end - start
    local = start.astimezone(zone)
    if span <= timedelta(hours=48):
        first = local.replace(minute=0, second=0, microsecond=0)
        epoch = int(first.timestamp())
        return 'hour', list(range(epoch, math.ceil(end.timestamp()), max(HOUR, slot)))
    unit, step = ('day', 1) if span <= timedelta(days=31) else ('week', 7)
    cursor = datetime(local.year, local.month, local.day)
    cells = []
    while cursor.replace(tzinfo=zone) < end:
        cells.append(int(cursor.replace(tzinfo=zone).timestamp()))
        cursor += timedelta(days=step)
    return unit, cells


def _slots(queryset, field, slot):
    """{device pk: {slot number: average of the field}}"""
    rows = (
        queryset.annotate(bucket=EpochBucket('recorded_at', slot))
        .values_list('device_id', 'bucket')
        .annotate(average=Avg(field))
        .order_by()
    )
    out = {}
    for pk, bucket, average in rows:
        if average is not None:
            out.setdefault(pk, {})[int(bucket) // slot] = average
    return out


def _fill_slow_polling(per_device):
    """
    With an earlier, slower polling interval only every second or third slot has a reading. A
    reading then stands for the slots up to the next poll of that day.
    """
    days = {}
    numbers = sorted(set().union(*per_device.values()))
    for previous, number in zip(numbers, numbers[1:]):
        days.setdefault(previous // SLOTS_PER_BLOCK, []).append(number - previous)
    reach = {}
    for day, gaps in days.items():
        gaps.sort()
        reach[day] = min(MAX_REACH, gaps[int(len(gaps) * 0.85)]) if len(gaps) >= 3 else 1
    if all(value == 1 for value in reach.values()):
        return per_device
    out = {}
    for pk, slots in per_device.items():
        filled = dict(slots)
        for number, value in slots.items():
            for following in range(number + 1, number + reach.get(number // SLOTS_PER_BLOCK, 1)):
                if following in slots:
                    break
                filled[following] = value
        out[pk] = filled
    return out


def _usual_hashrates(devices, start, end):
    """Median of the daily averages, for miners that do not report an expected hashrate."""
    rows = (
        DeviceMiningStats.objects.filter(
            device__in=devices, recorded_at__gte=start, recorded_at__lt=end, hashrate_ghs__gt=0,
        )
        .annotate(bucket=EpochBucket('recorded_at', DAY))
        .values_list('device_id', 'bucket')
        .annotate(average=Avg('hashrate_ghs'))
        .order_by()
    )
    daily = {}
    for pk, _, average in rows:
        daily.setdefault(pk, []).append(average)
    return {pk: median(values) for pk, values in daily.items() if len(values) >= MIN_USUAL_DAYS}


class _Reported:
    """Expected hashrate that a miner reported, hour by hour, carried over gaps."""

    def __init__(self, hours):
        self.hours = sorted(hours)
        self.values = [hours[h] for h in self.hours]

    def at(self, epoch):
        return self.values[max(0, bisect_right(self.hours, epoch) - 1)]


def _reported_hashrates(devices, start, end):
    rows = (
        DeviceSystemInfo.objects.filter(
            device__in=devices, recorded_at__gte=start, recorded_at__lt=end, expected_hashrate_ghs__gt=0,
        )
        .annotate(bucket=EpochBucket('recorded_at', HOUR))
        .values_list('device_id', 'bucket')
        .annotate(average=Avg('expected_hashrate_ghs'))
        .order_by()
    )
    hours = {}
    for pk, bucket, average in rows:
        hours.setdefault(pk, {})[int(bucket)] = average
    for device in devices:
        earlier = (
            DeviceSystemInfo.objects.filter(device=device, expected_hashrate_ghs__gt=0, recorded_at__lt=start)
            .order_by('-recorded_at')
            .first()
        )
        if earlier:
            hours.setdefault(device.pk, {})[int(earlier.recorded_at.timestamp())] = earlier.expected_hashrate_ghs
    return {pk: _Reported(values) for pk, values in hours.items()}


class _Tally:
    """Sums over slots, in GH/s times slots."""

    __slots__ = ('normal', 'got', 'offline')

    def __init__(self):
        self.normal = self.got = self.offline = 0.0

    def add(self, other):
        for name in self.__slots__:
            setattr(self, name, getattr(self, name) + getattr(other, name))

    @property
    def slow(self):
        """Hashrate jumps from reading to reading, so only the average can be too low."""
        return max(0.0, self.normal - self.offline - self.got)


def _shares(normal, offline, slow):
    """Three percentages that add up to 100. Extra hashrate does not hide time offline."""
    if not normal:
        return {'reached_percent': None, 'offline_percent': None, 'slow_percent': None}
    offline_percent = round(offline / normal * 100, 1)
    slow_percent = round(slow / normal * 100, 1)
    return {
        'reached_percent': round(100 - offline_percent - slow_percent, 1),
        'offline_percent': offline_percent,
        'slow_percent': slow_percent,
    }


def _device_tallies(slots, span, slot, cells, normal_at, silent, witness_since):
    """One _Tally per cell. A slot in which nothing at all was recorded is not counted."""
    tallies = [_Tally() for _ in cells]
    for number in range(*span):
        value = slots.get(number)
        if value is None and witness_since is not None and number >= witness_since and number not in silent:
            continue
        epoch = number * slot
        normal = normal_at(epoch)
        tally = tallies[max(0, bisect_right(cells, epoch) - 1)]
        tally.normal += normal
        if value is None:
            tally.offline += normal
            continue
        tally.got += value
    return tallies


def _pool_comparison(settings, devices, window, slot):
    address = (getattr(settings, f'{settings.pool_type}_address', '') or '').strip()
    if not address:
        return None
    pool_url = getattr(settings, f'{settings.pool_type}_url', '') or ''
    pool_rows = (
        PoolStats.objects.filter(
            pool_type=settings.pool_type, pool_address__iexact=address,
            recorded_at__gte=window.start, recorded_at__lt=window.end,
        )
        .annotate(
            bucket=EpochBucket('recorded_at', slot),
            value=Coalesce('hashrate_1m_ghs', 'hashrate_5m_ghs', 'hashrate_1h_ghs', 'hashrate_1d_ghs'),
        )
        .filter(value__isnull=False)
        .values_list('bucket')
        .annotate(average=Avg('value'))
        .order_by()
    )
    pool = {int(bucket) // slot: average for bucket, average in pool_rows}
    samples = DeviceMiningStats.objects.filter(
        device__in=devices, recorded_at__gte=window.start, recorded_at__lt=window.end,
    )
    # A miner on another pool or address is not part of what this pool sees
    on_pool = Q(pool_user__isnull=True) | Q(pool_user='') | Q(pool_user__istartswith=address.split('.')[0])
    other_pools = [
        url for url in samples.order_by().values_list('pool_url', flat=True).distinct()
        if url and stratum_matches_pool(url, settings.pool_type, pool_url) is False
    ]
    miners = _slots(samples.filter(on_pool).exclude(pool_url__in=other_pools), 'hashrate_ghs', slot)
    elsewhere = sum(1 for d in devices if d.pk not in miners)
    totals = {}
    for slots in miners.values():
        for number, value in slots.items():
            totals[number] = totals.get(number, 0) + value
    shared = pool.keys() & totals.keys()
    enough = len(shared) * slot >= MIN_POOL_SECONDS
    reported = sum(totals[n] for n in shared) / len(shared) if enough else None
    seen = sum(pool[n] for n in shared) / len(shared) if enough else None
    return {
        'pool_type': settings.pool_type,
        'enough_data': enough,
        'hours': round(len(shared) * slot / HOUR, 1),
        'miners_ghs': _round(reported),
        'pool_ghs': _round(seen),
        'difference_percent': round((seen / reported - 1) * 100, 1) if reported else None,
        'miners_not_counted': elsewhere,
    }


def _recorded_part(window, settings):
    """(window without the future and without deleted readings, days of history when it was cut)"""
    now = timezone.now()
    end = min(window.end, now)
    start = min(window.start, end - timedelta(hours=1))
    days = settings.metrics_retention_days
    if days > 0 and start < now - timedelta(days=days, hours=1):
        oldest = min(now - timedelta(days=days), end - timedelta(hours=1))
        return replace(window, start=oldest, end=end), days
    return replace(window, start=start, end=end), None


def build_performance(window, zone):
    settings = CollectorSettings.get_settings()
    slot = slot_seconds_for(settings.polling_interval_minutes)
    devices = list(Device.objects.filter(is_active=True).order_by('name'))
    window, history_days = _recorded_part(window, settings)
    start = window.start
    in_range = {'recorded_at__gte': start, 'recorded_at__lt': window.end}

    samples = _fill_slow_polling(
        _slots(DeviceMiningStats.objects.filter(device__in=devices, **in_range), 'hashrate_ghs', slot),
    )
    pool_slots = {
        int(b) // slot
        for b in PoolStats.objects.filter(**in_range)
        .annotate(bucket=EpochBucket('recorded_at', slot))
        .values_list('bucket', flat=True).order_by().distinct()
    }
    any_sample = pool_slots.union(*(s.keys() for s in samples.values()))
    recent = int((window.end - RECENT_POOL).timestamp() // slot)
    pool_since = None
    if pool_slots and max(pool_slots) >= recent:
        pool_since = PoolStats.objects.aggregate(first=Min('recorded_at'))['first']
    first_reading, last_reading = {}, {}
    for pk, first, last in (
        DeviceMiningStats.objects.filter(device__in=devices, recorded_at__lt=window.end)
        .values_list('device_id').annotate(first=Min('recorded_at'), last=Max('recorded_at')).order_by()
    ):
        first_reading[pk], last_reading[pk] = first, last

    reported = _reported_hashrates(devices, start, window.end)
    usual = _usual_hashrates(
        [d for d in devices if d.pk not in reported],
        min(start, window.end - timedelta(days=USUAL_DAYS)), window.end,
    )
    for device in devices:
        # Offline for weeks: what was usual before it stopped
        if device.pk in last_reading and device.pk not in reported and device.pk not in usual:
            last = last_reading[device.pk] + timedelta(seconds=1)
            usual.update(_usual_hashrates([device], last - timedelta(days=USUAL_DAYS), last))
    unit, cells = time_cells(start, window.end, zone, slot)
    last_slot_end = int(window.end.timestamp() // slot) * slot
    cells = [c for c in cells if c < last_slot_end] or cells[:1]

    normal_total = offline_total = slow_total = 0.0
    miners = []
    for device in devices:
        row = {
            'make': device.make, 'device_id': device.device_id, 'name': device.name,
            'normal_source': None, 'normal_ghs': None, 'average_ghs': None, 'lost_ghs': None,
            'reached_percent': None, 'offline_percent': None, 'slow_percent': None,
            'cells': [None] * len(cells),
        }
        miners.append(row)
        first = first_reading.get(device.pk)
        if first is None:
            continue
        if device.pk in reported:
            row['normal_source'], normal_at = 'reported', reported[device.pk].at
        elif device.pk in usual:
            level = usual[device.pk]
            row['normal_source'], normal_at = 'usual', lambda _epoch, level=level: level
        else:
            continue
        witnesses = [first_reading[pk] for pk in samples if pk != device.pk]
        if pool_since is not None:
            witnesses.append(pool_since)
        begin = max(start, first)
        span = (math.ceil(begin.timestamp() / slot), math.floor(window.end.timestamp() / slot))
        tallies = _device_tallies(
            samples.get(device.pk, {}), span, slot, cells, normal_at,
            any_sample, min(witnesses).timestamp() // slot if witnesses else None,
        )
        total = _Tally()
        for tally in tallies:
            total.add(tally)
        if not total.normal:
            continue
        normal_total += total.normal
        offline_total += total.offline
        slow_total += total.slow
        counted = total.normal
        normal = normal_at(int(window.end.timestamp()))
        row.update(_shares(total.normal, total.offline, total.slow))
        row['normal_ghs'] = _round(normal)
        row['average_ghs'] = _round(total.got / counted * normal)
        row['lost_ghs'] = _round((total.offline + total.slow) / counted * normal)
        row['cells'] = [_shares(t.normal, t.offline, t.slow) if t.normal else None for t in tallies]

    miners.sort(key=lambda m: (m['lost_ghs'] is None, -((m['offline_percent'] or 0) + (m['slow_percent'] or 0)), m['name']))
    return {
        'from': start.isoformat(),
        'to': window.end.isoformat(),
        'history_days': history_days,
        'cell_unit': unit,
        'cell_hours': max(HOUR, slot) // HOUR if unit == 'hour' else None,
        'cells': [datetime.fromtimestamp(c, tz=dt_timezone.utc).isoformat() for c in cells],
        'fleet': _shares(normal_total, offline_total, slow_total),
        'miners': miners,
        'pool': _pool_comparison(settings, devices, window, slot),
    }


def _energy(start, end, slot, settings, zone):
    """({device pk: [kWh at the normal price, kWh at the second price]}, percent of the time with a reading)"""
    period = None
    if settings.energy_second_rate_enabled:
        period = (
            minute_of_day(settings.energy_second_rate_start),
            minute_of_day(settings.energy_second_rate_end),
        )
    slot_start = start - timedelta(seconds=start.timestamp() % slot)
    rows = DeviceHardwareStats.objects.filter(
        recorded_at__gte=slot_start, recorded_at__lt=end, power_watts__gt=0,
    )
    out = {}
    second = {}
    hours = {}
    first, last = start.timestamp(), end.timestamp()
    for pk, slots in _fill_slow_polling(_slots(rows, 'power_watts', slot)).items():
        totals = out.setdefault(pk, [0.0, 0.0])
        for number, watts in slots.items():
            if number not in second:
                hours[number] = max(0, min(last, (number + 1) * slot) - max(first, number * slot)) / HOUR
                local = datetime.fromtimestamp(number * slot, tz=zone)
                second[number] = bool(period and period[0] != period[1] and in_period(
                    local.hour * 60 + local.minute, *period,
                ))
            totals[second[number]] += watts / 1000 * hours[number]
    return out, min(100.0, round(sum(hours.values()) * HOUR / (last - first) * 100, 1))


def build_energy(window, zone):
    settings = CollectorSettings.get_settings()
    slot = slot_seconds_for(settings.polling_interval_minutes)
    rates = (float(settings.energy_rate), float(settings.energy_second_rate))
    window, history_days = _recorded_part(window, settings)
    start = window.start
    length = window.end - start
    used, measured = _energy(start, window.end, slot, settings, zone)
    before, measured_before = _energy(start - length, start, slot, settings, zone)
    first = DeviceHardwareStats.objects.order_by('recorded_at').values_list('recorded_at', flat=True).first()
    has_before = (
        first is not None and first <= start - length + timedelta(seconds=2 * slot)
        and min(measured, measured_before) >= MIN_COMPARED_PERCENT
    )

    def cost(kwh):
        return kwh[0] * rates[0] + kwh[1] * rates[1]

    def total(per_device):
        if not per_device:
            return None
        kwh = [sum(values) for values in zip(*per_device.values())]
        return {'kwh': _round(sum(kwh)), 'cost': _round(cost(kwh))}

    miners = [
        {
            'make': d.make, 'device_id': d.device_id, 'name': d.name,
            'kwh': _round(sum(used[d.pk])), 'cost': _round(cost(used[d.pk])),
            'previous_kwh': _round(sum(before[d.pk])) if has_before and d.pk in before else None,
        }
        for d in Device.objects.filter(pk__in=used.keys())
    ]
    miners.sort(key=lambda m: -m['kwh'])
    second = None
    if settings.energy_second_rate_enabled and used:
        kwh = sum(values[1] for values in used.values())
        second = {
            'kwh': _round(kwh), 'cost': _round(kwh * rates[1]), 'rate': rates[1],
            'start': settings.energy_second_rate_start, 'end': settings.energy_second_rate_end,
        }
    without_power = Device.objects.filter(
        Exists(DeviceMiningStats.objects.filter(
            device=OuterRef('pk'), recorded_at__gte=start, recorded_at__lt=window.end, hashrate_ghs__gt=0,
        )),
        is_active=True,
    ).exclude(pk__in=used.keys()).order_by('name').values_list('name', flat=True)
    return {
        'from': start.isoformat(),
        'to': window.end.isoformat(),
        'currency': settings.energy_currency,
        'rate': rates[0],
        'history_days': history_days,
        'measured_percent': measured,
        'without_power': list(without_power),
        'used': total(used),
        'previous': total(before) if has_before else None,
        'second_rate': second,
        'miners': miners,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def performance_view(request):
    return Response(build_performance(parse_time_window(request.query_params), zone_from(request.query_params)))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def energy_view(request):
    return Response(build_energy(parse_time_window(request.query_params), zone_from(request.query_params)))

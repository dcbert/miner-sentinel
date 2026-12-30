"""Fleet totals and the latest reading of every miner, for the pages that list miners."""
from datetime import datetime
from datetime import timezone as dt_timezone

from django.core.cache import cache
from django.db.models import Avg, Max
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .chart_buckets import HOUR, EpochBucket
from .metrics import current_fleet, efficiency_j_per_th, is_answering, latest_rows
from .models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
)
from .tariff import settings_rate

SPARKLINE_HOURS = 24
BEST_CACHE_KEY = 'miners-summary-best-difficulty'
BEST_CACHE_SECONDS = 600


def _round(value, digits):
    return None if value is None else round(value, digits)


def _stored_best():
    """
    Highest best difficulty per device in the whole history.

    It reads every row, so it is cached. A newer record is in the latest reading.
    """
    best = cache.get(BEST_CACHE_KEY)
    if best is None:
        rows = (
            DeviceMiningStats.objects.filter(best_difficulty__gt=0)
            .values('device_id')
            .annotate(best=Max('best_difficulty'))
            .order_by()
        )
        best = {row['device_id']: row['best'] for row in rows}
        cache.set(BEST_CACHE_KEY, best, BEST_CACHE_SECONDS)
    return best


def _sparklines(devices, now):
    """{device pk: hourly average hashrate, oldest first, None without a reading}."""
    first = (int(now.timestamp()) // HOUR - SPARKLINE_HOURS + 1) * HOUR
    rows = (
        # Naming the devices makes the database use the (device, recorded_at) index
        DeviceMiningStats.objects.filter(
            device__in=devices.values('pk'),
            recorded_at__gte=datetime.fromtimestamp(first, tz=dt_timezone.utc),
        )
        .annotate(bucket=EpochBucket('recorded_at', HOUR))
        .values('device_id', 'bucket')
        .annotate(average=Avg('hashrate_ghs'))
        .order_by()
    )
    series = {}
    for row in rows:
        index = (int(row['bucket']) - first) // HOUR
        if index < SPARKLINE_HOURS:
            values = series.setdefault(row['device_id'], [None] * SPARKLINE_HOURS)
            values[index] = _round(row['average'], 2)
    return series


def _expected_total(devices, mining, expected):
    """None unless every miner in the hashrate total has a value, so that both can be compared."""
    values = [expected.get(d.pk) for d in devices if d.pk in mining]
    return round(sum(values), 2) if values and all(values) else None


def build_summary(now=None):
    now = now or timezone.now()
    settings = CollectorSettings.get_settings()
    devices = Device.objects.all().order_by('name', 'pk')
    mining = latest_rows(DeviceMiningStats, devices)
    hardware = latest_rows(DeviceHardwareStats, devices)
    expected = {
        pk: row.expected_hashrate_ghs or None
        for pk, row in latest_rows(DeviceSystemInfo, devices).items()
    }
    sparklines = _sparklines(devices, now)
    stored_best = _stored_best()

    miners = []
    newest = None
    for device in devices:
        sample = mining.get(device.pk)
        reading = hardware.get(device.pk)
        hashrate = sample.hashrate_ghs if sample else None
        power = reading.power_watts if reading else None
        recorded_at = max((row.recorded_at for row in (sample, reading) if row), default=None)
        if device.is_active and recorded_at and (newest is None or recorded_at > newest):
            newest = recorded_at
        best = max(
            filter(None, (stored_best.get(device.pk), sample.best_difficulty if sample else None)),
            default=None,
        )
        miners.append({
            'id': device.pk,
            'make': device.make,
            'device_id': device.device_id,
            'name': device.name,
            'ip_address': device.ip_address,
            'is_active': device.is_active,
            'last_seen_at': device.last_seen_at,
            'error_message': device.error_message or None,
            'recorded_at': recorded_at,
            'hashrate_ghs': _round(hashrate, 2),
            'expected_hashrate_ghs': _round(expected.get(device.pk), 2),
            'temperature_c': _round(reading.temperature_c if reading else None, 1),
            'power_watts': _round(power, 1),
            'efficiency_j_per_th': efficiency_j_per_th(hashrate, power),
            'shares_accepted': sample.shares_accepted if sample else None,
            'best_difficulty': best,
            'sparkline': sparklines.get(device.pk, [None] * SPARKLINE_HOURS),
        })

    enabled = [d for d in devices if d.is_active]
    totals = current_fleet(devices, mining, hardware, now)
    online = sum(1 for d in enabled if is_answering(d, now))
    rate = settings_rate(settings)
    power_total = totals['power_watts']
    cost = None if power_total is None or rate <= 0 else power_total / 1000 * 24 * rate

    return {
        'newest_sample_at': newest,
        'polling_interval_minutes': settings.polling_interval_minutes,
        'temperature_limit_c': settings.get_notification_rules()['temperature_high']['threshold_c'],
        'fleet': {
            'enabled': len(enabled),
            'online': online,
            'offline': len(enabled) - online,
            'disabled': len(miners) - len(enabled),
            'hashrate_ghs': _round(totals['hashrate_ghs'], 2),
            'expected_hashrate_ghs': _expected_total(totals['devices'], mining, expected),
            'power_watts': _round(power_total, 1),
            'efficiency_j_per_th': totals['efficiency_j_per_th'],
            'energy_cost_per_day': _round(cost, 2),
            'energy_currency': settings.energy_currency,
        },
        'miners': miners,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def miners_summary(request):
    return Response(build_summary())

"""One definition per fleet metric; docs/guide/metrics.md describes them."""
from datetime import timedelta

from django.db.models import OuterRef, Subquery
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import DeviceMiningStats, PoolStats

# STALE_MAX_AGE_MS in frontend/src/lib/devices.js
ANSWER_MAX_AGE = timedelta(minutes=60)


def is_answering(device, now):
    """Neither disabled nor offline, the same rule as getDeviceStatus in the frontend."""
    return bool(
        device.is_active
        and not device.error_message
        and device.last_seen_at
        and now - device.last_seen_at <= ANSWER_MAX_AGE
    )


def latest_rows(model, devices):
    """{device pk: newest row} in one query, with one index lookup per device."""
    newest = model.objects.filter(device=OuterRef('pk')).order_by('-recorded_at').values('pk')[:1]
    ids = devices.annotate(row=Subquery(newest)).values('row')
    return {row.device_id: row for row in model.objects.filter(pk__in=ids).order_by()}


def current_fleet(devices, mining, hardware, now=None):
    """
    Current totals over the miners that answer; None when no miner has the value.

    ``mining`` and ``hardware`` are the results of latest_rows for ``devices``.
    """
    now = now or timezone.now()
    answering = [d for d in devices if is_answering(d, now)]
    hashrates = [mining[d.pk].hashrate_ghs or 0 for d in answering if d.pk in mining]
    powers = [
        hardware[d.pk].power_watts
        for d in answering
        if d.pk in hardware and hardware[d.pk].power_watts is not None
    ]
    return {
        'devices': answering,
        'hashrate_ghs': sum(hashrates) if hashrates else None,
        'power_watts': sum(powers) if powers else None,
        'efficiency_j_per_th': fleet_efficiency_j_per_th(
            (mining.get(d.pk), hardware.get(d.pk)) for d in answering
        ),
    }


def efficiency_j_per_th(hashrate_ghs, power_watts):
    if not hashrate_ghs or power_watts is None:
        return None
    return round(power_watts / (hashrate_ghs / 1000), 2)


def best_device_sample(queryset=None):
    """Highest best difficulty in the stored history, at the time it was first seen."""
    if queryset is None:
        queryset = DeviceMiningStats.objects.all()
    return (
        queryset.filter(best_difficulty__gt=0)
        .select_related('device')
        .order_by('-best_difficulty', 'recorded_at')
        .first()
    )


def device_best_share(queryset=None):
    return _share_dict(best_device_sample(queryset))


def _share_dict(row):
    if not row:
        return None
    return {
        'difficulty': row.best_difficulty,
        'device_id': row.device.device_id,
        'device_name': row.device.name,
        'make': row.device.make,
        'recorded_at': row.recorded_at.isoformat(),
    }


def pool_best_share():
    row = PoolStats.objects.order_by('-recorded_at').first()
    difficulty = (row.best_ever or row.best_share) if row else None
    if not difficulty:
        return None
    return {
        'difficulty': difficulty,
        'pool_type': row.pool_type,
        'recorded_at': row.recorded_at.isoformat(),
    }


def best_share_summary(device_row):
    return {'device': _share_dict(device_row), 'pool': pool_best_share()}


def fleet_efficiency_j_per_th(samples):
    """Power over hashrate of (mining, hardware) pairs, from miners that report both."""
    power_total = hashrate_total = 0.0
    for mining, hardware in samples:
        if not mining or not hardware or not mining.hashrate_ghs or not hardware.power_watts:
            continue
        power_total += hardware.power_watts
        hashrate_total += mining.hashrate_ghs
    return efficiency_j_per_th(hashrate_total, power_total)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def best_share_view(request):
    return Response(best_share_summary(best_device_sample()))

"""Miner settings over time: what changed, what it did, and the results at each setting."""
from datetime import timedelta

from django.core.cache import cache
from django.db import connection
from django.db.models import Avg, Count, F, Q, TextField, Value, Window
from django.db.models.fields.json import KT
from django.db.models.functions import Abs, Coalesce, Lead
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .chart_buckets import HOUR, EpochBucket
from .counters import share_increases
from .metrics import efficiency_j_per_th
from .models import (
    AlertEvent,
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
    TuningRun,
)
from .uptime import slot_seconds_for

HISTORY = timedelta(days=90)
SIDE = timedelta(days=7)
# Changes close together, such as an auto-tune run, are one change
GROUP_GAP = timedelta(hours=2)
# The miner restarts and warms up
SETTLE = timedelta(hours=1)
MIN_SECONDS = 6 * HOUR
MAX_CHANGES = 20
# Both read the whole history
CACHE_SECONDS = 600
# An Avalon sets its frequency itself all the time, so its readings show no user change
FIXED_FREQUENCY_MAKES = (Device.MAKE_BITAXE, Device.MAKE_NMAXE, Device.MAKE_NERDNOS)


def _round(value, digits=2):
    return None if value is None else round(value, digits)


def _previous(field):
    return Window(Lead(field), partition_by=[F('device_id')], order_by=F('recorded_at').desc())


def _reading_changes(devices, since):
    by_pk = {d.pk: d for d in devices}
    frequencies = (
        DeviceHardwareStats.objects.filter(
            device__in=[d for d in devices if d.make in FIXED_FREQUENCY_MAKES],
            recorded_at__gte=since, frequency_mhz__gt=0,
        )
        .annotate(before=_previous('frequency_mhz'))
        .annotate(step=Abs(F('frequency_mhz') - F('before')))
        .filter(step__gte=1)
        .order_by()
        .values_list('device_id', 'recorded_at', 'before', 'frequency_mhz')
    )
    for pk, at, before, after in frequencies:
        yield by_pk[pk], at, 'frequency', round(before), round(after)

    system = (
        DeviceSystemInfo.objects.filter(device__in=devices, recorded_at__gte=since)
        .annotate(
            version=Coalesce('firmware_version', Value('')),
            voltage=Coalesce(KT('details__core_voltage'), Value(''), output_field=TextField()),
        )
        .annotate(version_before=_previous('version'), voltage_before=_previous('voltage'))
        .filter(~Q(version=F('version_before')) | ~Q(voltage=F('voltage_before')))
        .order_by('recorded_at')
        .values_list('device_id', 'recorded_at', 'version_before', 'version', 'voltage_before', 'voltage')
    )
    known = {}
    for pk, at, version_before, version, voltage_before, voltage in system:
        for kind, before, after in (('firmware', version_before, version), ('voltage', voltage_before, voltage)):
            # A reading without the value is no change, but the next one can be
            before = before or known.get((pk, kind))
            if before and after and before != after:
                yield by_pk[pk], at, kind, before, after
            known[pk, kind] = after or before


def _logged_changes(devices, since):
    by_pk = {d.pk: d for d in devices}
    events = AlertEvent.objects.filter(
        device__in=devices, created_at__gte=since,
        event_type__in=('fan_changed', 'workmode_changed', 'profile_changed'),
    )
    for event in events:
        payload = event.payload if isinstance(event.payload, dict) else {}
        if payload.get('success') is not True:
            continue
        result = payload.get('result') if isinstance(payload.get('result'), dict) else {}
        if isinstance(result.get('result'), dict):
            result = result['result']
        params = result.get('params') if isinstance(result.get('params'), dict) else {}
        if event.event_type in ('workmode_changed', 'profile_changed'):
            kind = event.event_type.removesuffix('_changed')
            yield by_pk[event.device_id], event.created_at, kind, None, params.get('label')
        else:
            percent = params.get('percent', params.get('fanspeed'))
            automatic = params.get('auto') is True or params.get('autofanspeed') == 1
            value = 'automatic' if automatic else f'{percent}%' if percent is not None else None
            yield by_pk[event.device_id], event.created_at, 'fan', None, value


def _tuned_workmodes(devices, since):
    """An auto-tune run sets the work mode of an Avalon without a log entry for each step."""
    by_pk = {d.pk: d for d in devices}
    runs = TuningRun.objects.filter(
        device__in=devices, finished_at__gte=since, status__in=('completed', 'reverted'),
    )
    for run in runs:
        labels = {
            s.get('workmode'): str(s.get('label') or '').removesuffix(' work mode') or None
            for s in run.steps or [] if isinstance(s, dict)
        }
        before = (run.original or {}).get('workmode')
        index = (run.result or {}).get('best_index')
        best = next((s.get('workmode') for s in run.steps or [] if s.get('index') == index), None)
        if before is None or best is None or best == before:
            continue
        yield by_pk[run.device_id], run.finished_at, 'workmode', None, labels.get(best)
        if run.status == 'reverted':
            yield by_pk[run.device_id], run.updated_at, 'workmode', None, labels.get(before)


def _group(changes):
    """[{device, start, end, items: {kind: [from, to]}}] in time order for each device."""
    groups = []
    for device, at, kind, before, after in sorted(changes, key=lambda c: (c[0].pk, c[1])):
        last = groups[-1] if groups else None
        if last is None or last['device'].pk != device.pk or at - last['end'] > GROUP_GAP:
            last = {'device': device, 'start': at, 'end': at, 'items': {}}
            groups.append(last)
        last['end'] = at
        last['items'].setdefault(kind, [before, after])[1] = after
    for group in groups:
        group['items'] = {
            kind: pair for kind, pair in group['items'].items() if pair[0] is None or pair[0] != pair[1]
        }
    return [g for g in groups if g['items']]


def _side(device, start, end, slot):
    """Averages while the miner was hashing, or None with less than 6 hours of readings."""
    if end <= start:
        return None
    mining = DeviceMiningStats.objects.filter(device=device, recorded_at__gte=start, recorded_at__lt=end)
    hashing = mining.filter(hashrate_ghs__gt=0).annotate(bucket=EpochBucket('recorded_at', slot)).aggregate(
        hashrate=Avg('hashrate_ghs'), slots=Count('bucket', distinct=True),
    )
    if hashing['slots'] * slot < MIN_SECONDS:
        return None
    hardware = DeviceHardwareStats.objects.filter(
        device=device, recorded_at__gte=start, recorded_at__lt=end, power_watts__gt=0,
    ).aggregate(power=Avg('power_watts'))
    warm = DeviceHardwareStats.objects.filter(
        device=device, recorded_at__gte=start, recorded_at__lt=end, temperature_c__gt=0,
    ).aggregate(temperature=Avg('temperature_c'))
    shares = share_increases(mining, 3650 * 24 * HOUR).values()
    accepted, rejected = (sum(values) for values in zip(*shares)) if shares else (0, 0)
    return {
        'hours': round(hashing['slots'] * slot / HOUR, 1),
        'hashrate_ghs': _round(hashing['hashrate']),
        'power_watts': _round(hardware['power'], 1),
        'efficiency_j_per_th': efficiency_j_per_th(hashing['hashrate'], hardware['power']),
        'temperature_c': _round(warm['temperature'], 1),
        'rejected_percent': _round(rejected / (accepted + rejected) * 100, 2) if accepted + rejected else None,
    }


def build_changes(now=None):
    now = now or timezone.now()
    slot = slot_seconds_for(CollectorSettings.get_settings().polling_interval_minutes)
    devices = list(Device.objects.filter(is_active=True))
    since = now - HISTORY
    groups = _group([*_reading_changes(devices, since), *_logged_changes(devices, since), *_tuned_workmodes(devices, since)])
    neighbours = {}
    for index, group in enumerate(groups):
        previous = groups[index - 1] if index and groups[index - 1]['device'].pk == group['device'].pk else None
        following = groups[index + 1] if index + 1 < len(groups) else None
        if following and following['device'].pk != group['device'].pk:
            following = None
        neighbours[id(group)] = previous, following

    results = []
    for group in sorted(groups, key=lambda g: g['end'], reverse=True)[:MAX_CHANGES]:
        previous, following = neighbours[id(group)]
        device = group['device']
        before_start = group['start'] - SIDE
        if previous:
            before_start = max(before_start, previous['end'] + SETTLE)
        after_start = group['end'] + SETTLE
        after_end = min(after_start + SIDE, following['start'] if following else now, now)
        after = _side(device, after_start, after_end, slot)
        results.append({
            'make': device.make,
            'device_id': device.device_id,
            'name': device.name,
            'at': group['end'].isoformat(),
            'items': [{'kind': kind, 'from': a, 'to': b} for kind, (a, b) in group['items'].items()],
            'before': _side(device, before_start, group['start'], slot),
            'after': after,
            'measuring': after is None and following is None and now < after_start + timedelta(days=1),
        })
    return results


def build_settings(now=None):
    """Averages at each frequency and core voltage. The three readings of one poll share their time."""
    now = now or timezone.now()
    slot = slot_seconds_for(CollectorSettings.get_settings().polling_interval_minutes)
    devices = {
        d.pk: d for d in Device.objects.filter(is_active=True, make__in=FIXED_FREQUENCY_MAKES).order_by('name')
    }
    if not devices:
        return []
    sqlite = connection.vendor == 'sqlite'
    voltage = "json_extract(s.details, '$.core_voltage')" if sqlite else "s.details->>'core_voltage'"
    bucket = (
        f"CAST(strftime('%%s', m.recorded_at) AS INTEGER) / {slot}" if sqlite
        else f'FLOOR(EXTRACT(EPOCH FROM m.recorded_at) / {slot})'
    )
    marks = ', '.join(['%s'] * len(devices))
    sql = (
        f'SELECT m.device_id, CAST(ROUND(h.frequency_mhz) AS INTEGER) AS mhz, CAST({voltage} AS TEXT) AS mv, '
        f'COUNT(DISTINCT {bucket}), AVG(m.hashrate_ghs), AVG(NULLIF(h.power_watts, 0)), '
        'AVG(NULLIF(h.temperature_c, 0)), MAX(m.recorded_at) '
        'FROM device_mining_stats m '
        'JOIN device_hardware_stats h ON h.device_id = m.device_id AND h.recorded_at = m.recorded_at '
        'LEFT JOIN device_system_info s ON s.device_id = m.device_id AND s.recorded_at = m.recorded_at '
        f'WHERE m.device_id IN ({marks}) AND m.recorded_at >= %s AND m.hashrate_ghs > 0 AND h.frequency_mhz > 0 '
        'GROUP BY 1, 2, 3'
    )
    since = connection.ops.adapt_datetimefield_value(now - HISTORY)
    with connection.cursor() as cursor:
        cursor.execute(sql, [*devices, since])
        rows = cursor.fetchall()

    found = {}
    newest = {}
    for pk, mhz, millivolts, slots, hashrate, power, temperature, last in rows:
        setting = {
            'frequency_mhz': mhz,
            'core_voltage_mv': round(float(millivolts)) if millivolts else None,
            'hours': round(slots * slot / HOUR, 1),
            'hashrate_ghs': _round(hashrate),
            'power_watts': _round(power, 1),
            'efficiency_j_per_th': efficiency_j_per_th(hashrate, power),
            'temperature_c': _round(temperature, 1),
            'is_current': False,
        }
        if pk not in newest or str(last) > newest[pk][0]:
            newest[pk] = str(last), setting
        if slots * slot >= MIN_SECONDS:
            found.setdefault(pk, []).append(setting)
    for _, setting in newest.values():
        setting['is_current'] = True
    return [
        {
            'make': device.make, 'device_id': device.device_id, 'name': device.name,
            'settings': sorted(
                found[pk],
                key=lambda s: (s['efficiency_j_per_th'] is None, s['efficiency_j_per_th'] or 0, -s['hashrate_ghs']),
            ),
        }
        for pk, device in devices.items() if pk in found
    ]


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def changes_view(request):
    return Response({'changes': cache.get_or_set('analytics-changes', build_changes, CACHE_SECONDS)})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def settings_history_view(request):
    return Response({'miners': cache.get_or_set('analytics-settings', build_settings, CACHE_SECONDS)})

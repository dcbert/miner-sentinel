"""
Overview and detailed analytics using unified Device / PoolStats tables.
Preserves the existing API response shapes for the frontend.
"""
import logging
import math
from collections import defaultdict

from django.db.models import Avg, Count, Max, Min, Q, Sum
from django.db.models.functions import TruncDay, TruncHour
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .chart_buckets import (
    HOUR,
    bucket_hours,
    energy_trend,
    hourly_hardware,
    overview_trends,
)
from .counters import share_increases
from .metrics import (
    best_device_sample,
    best_share_summary,
    current_fleet,
    latest_rows,
)
from .models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    PoolStats,
)
from .network_data import (
    BLOCK_SUBSIDY_BTC,
    BLOCKS_PER_DAY,
    expected_btc_per_day,
    financial_summary,
    live_network_data,
)
from .tariff import settings_rate
from .time_window import parse_int_param as _parse_int_param
from .time_window import parse_time_window

logger = logging.getLogger(__name__)


def _format_difficulty(value):
    if not value or value <= 0:
        return '0'
    value = float(value)
    for unit, div in [('T', 1e12), ('G', 1e9), ('M', 1e6), ('K', 1e3)]:
        if value >= div:
            return f'{value / div:.2f} {unit}'
    return f'{value:.0f}'


def _format_time_duration(hours):
    if hours is None or hours <= 0:
        return 'N/A'
    if hours < 1:
        return f'{hours * 60:.0f} minutes'
    if hours < 24:
        return f'{hours:.1f} hours'
    days = hours / 24
    if days < 30:
        return f'{days:.1f} days'
    return f'{days / 30:.1f} months'


def _round(value, digits):
    """Round, keeping None as "no data"."""
    return None if value is None else round(value, digits)


def _percent(part, total, digits=2):
    return round(part / total * 100, digits) if total else None


def _make_label(make: str) -> str:
    return {
        Device.MAKE_BITAXE: 'Bitaxe',
        Device.MAKE_AVALON: 'Avalon',
    }.get(make, make.title() if make else 'Unknown')


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def overview_analytics(request):
    """Fleet overview KPIs from unified tables."""
    # Single coherent window (hours + optional absolute from/to)
    window = parse_time_window(request.query_params)
    hours, days = window.hours, window.days
    time_filter = window.as_filter()

    # Enabled for collection (registry flag) — not the same as "online"
    enabled_devices = Device.objects.filter(is_active=True)
    all_devices = Device.objects.all()
    bitaxe_count = enabled_devices.filter(make=Device.MAKE_BITAXE).count()
    avalon_count = enabled_devices.filter(make=Device.MAKE_AVALON).count()
    nmaxe_count = enabled_devices.filter(make=Device.MAKE_NMAXE).count()
    nerdnos_count = enabled_devices.filter(make=Device.MAKE_NERDNOS).count()
    enabled_device_count = enabled_devices.count()
    total_registered = all_devices.count()

    # Online ≈ enabled + recent last_seen + no error (align with frontend ONLINE_MAX_AGE)
    online_cutoff = window.end - timezone.timedelta(minutes=10)
    online_count = enabled_devices.filter(last_seen_at__gte=online_cutoff).filter(
        Q(error_message__isnull=True) | Q(error_message='')
    ).count()

    make_breakdown = list(
        all_devices.values('make').annotate(count=Count('id')).order_by('make')
    )
    devices_by_make = {row['make']: row['count'] for row in make_breakdown}

    # Charts and period KPIs share the same bounds so 1h/6h/custom match the picker
    mining_recent = DeviceMiningStats.objects.filter(**time_filter)
    mining_period = mining_recent
    hardware_recent = DeviceHardwareStats.objects.filter(**time_filter)
    hardware_period = hardware_recent
    pool_stats_recent = (
        PoolStats.objects.filter(**time_filter).order_by('-recorded_at').first()
    )
    pool_stats_period = PoolStats.objects.filter(**time_filter)

    # Backward-compat: active_devices = online count (fleet pulse "X online")
    result = {
        'overview': {
            'active_devices': online_count,
            'online_devices': online_count,
            'enabled_devices': enabled_device_count,
            'total_devices': total_registered,
            'offline_devices': max(0, enabled_device_count - online_count),
            'inactive_devices': max(0, total_registered - enabled_device_count),
            'bitaxe_devices': bitaxe_count,
            'avalon_devices': avalon_count,
            'nmaxe_devices': nmaxe_count,
            'nerdnos_devices': nerdnos_count,
            'devices_by_make': devices_by_make,
            'data_collection_period_hours': hours,
            'analysis_period_days': days,
            'window_start': window.start.isoformat(),
            'window_end': window.end.isoformat(),
            'last_updated': window.end.isoformat(),
        },
        'mining': {'current': {}, 'period': {}, 'efficiency': {}},
        'hardware': {'current': {}, 'period': {}, 'health': {}},
        'pool': {'current': {}, 'performance': {}},
        'financial': {},
        'trends': {},
    }

    latest_mining = latest_rows(DeviceMiningStats, enabled_devices)
    latest_hardware = latest_rows(DeviceHardwareStats, enabled_devices)
    fleet = current_fleet(enabled_devices, latest_mining, latest_hardware)
    current_hashrate_total_ghs = fleet['hashrate_ghs']
    current_power_total = fleet['power_watts']
    latest_samples = list(latest_mining.values())
    current_shares_accepted = current_shares_rejected = None
    if latest_samples:
        current_shares_accepted = sum(s.shares_accepted or 0 for s in latest_samples)
        current_shares_rejected = sum(s.shares_rejected or 0 for s in latest_samples)
    current_shares_total = (current_shares_accepted or 0) + (current_shares_rejected or 0)

    best_row = best_device_sample()
    result['best_share'] = best_share_summary(best_row)

    result['mining']['current'] = {
        'total_hashrate_ghs': _round(current_hashrate_total_ghs, 2),
        'total_hashrate_ths': (
            None if current_hashrate_total_ghs is None else round(current_hashrate_total_ghs / 1000, 4)
        ),
        'total_shares_accepted': current_shares_accepted,
        'total_shares_rejected': current_shares_rejected,
        'rejection_rate': _percent(current_shares_rejected, current_shares_total),
        'acceptance_rate': _percent(current_shares_accepted, current_shares_total),
        'best_share_difficulty': best_row.best_difficulty if best_row else None,
        'best_share_timestamp': best_row.recorded_at.isoformat() if best_row else None,
    }

    mining_agg = mining_period.aggregate(
        avg_hashrate=Avg('hashrate_ghs'),
        max_hashrate=Max('hashrate_ghs'),
        min_hashrate=Min('hashrate_ghs'),
        data_points=Count('id'),
    )
    # Fleet avg hashrate ≈ sum of per-device latest averages: use sum of max as crude upper bound
    # Prefer summing average hashrate per device for the period
    per_device_avg = (
        mining_period.values('device_id')
        .annotate(avg_hr=Avg('hashrate_ghs'))
        .aggregate(total=Sum('avg_hr'))
    )
    combined_avg_hashrate = per_device_avg['total']
    combined_max_hashrate = mining_agg['max_hashrate']
    combined_min_hashrate = mining_agg['min_hashrate']
    shares_by_bucket = share_increases(mining_period, (bucket_hours(hours) or 1) * HOUR)
    combined_shares_accepted = combined_shares_rejected = None
    if shares_by_bucket:
        combined_shares_accepted = sum(a for a, _ in shares_by_bucket.values())
        combined_shares_rejected = sum(r for _, r in shares_by_bucket.values())
    combined_shares_total = (combined_shares_accepted or 0) + (combined_shares_rejected or 0)
    combined_data_points = mining_agg['data_points'] or 0

    period_best = (
        DeviceMiningStats.objects.filter(
            **time_filter,
            best_difficulty__isnull=False,
        )
        .order_by('-best_difficulty')
        .first()
    )


    # Fleet stability from hourly totals (not min/max of every sample — avoids
    # offline zeros and mixed device scales destroying the score).
    # Averaged per miner first: a sum of samples makes a partial hour look like a drop
    fleet_by_hour = defaultdict(float)
    for row in (
        mining_period.annotate(bucket=TruncHour('recorded_at'))
        .values('bucket', 'device_id')
        .annotate(avg_hr=Avg('hashrate_ghs'))
        .order_by()
    ):
        fleet_by_hour[row['bucket']] += float(row['avg_hr'] or 0)
    hourly_totals = [total for total in fleet_by_hour.values() if total > 0]
    if len(hourly_totals) >= 2:
        avg_hr = sum(hourly_totals) / len(hourly_totals)
        var_hr = sum((t - avg_hr) ** 2 for t in hourly_totals) / len(hourly_totals)
        cv = (var_hr ** 0.5) / avg_hr if avg_hr else 0
        # CV 0 → 100% stable; CV ≥ 0.5 → 0%
        hashrate_stability = max(0.0, min(100.0, round((1.0 - min(cv / 0.5, 1.0)) * 100, 1)))
    elif len(hourly_totals) == 1:
        hashrate_stability = 100.0
    else:
        hashrate_stability = None

    result['mining']['period'] = {
        'avg_hashrate_ghs': _round(combined_avg_hashrate, 2),
        'max_hashrate_ghs': _round(combined_max_hashrate, 2),
        'min_hashrate_ghs': _round(combined_min_hashrate, 2),
        'hashrate_stability': hashrate_stability,
        'total_shares_accepted': combined_shares_accepted,
        'total_shares_rejected': combined_shares_rejected,
        'total_shares': combined_shares_total if combined_data_points else None,
        'data_points': combined_data_points,
        'best_share_difficulty': period_best.best_difficulty if period_best else None,
        'best_share_timestamp': period_best.recorded_at.isoformat() if period_best else None,
    }

    result['mining']['efficiency'] = {
        'shares_per_hour': (
            round(combined_shares_accepted / hours, 1)
            if hours > 0 and combined_shares_accepted is not None else None
        ),
        'shares_per_day': (
            round(combined_shares_accepted / days, 1)
            if days > 0 and combined_shares_accepted is not None else None
        ),
        'rejection_rate': _percent(combined_shares_rejected, combined_shares_total),
        'best_share_ever': best_row.best_difficulty if best_row else None,
        'best_share_timestamp': best_row.recorded_at.isoformat() if best_row else None,
        'avg_efficiency': (
            round(combined_avg_hashrate / enabled_device_count, 2)
            if enabled_device_count and combined_avg_hashrate is not None else None
        ),
    }

    current_temp_total = current_fan_speed_total = 0.0
    current_temp_count = current_fan_speed_count = 0
    current_power_count = sum(
        1 for d in fleet['devices']
        if d.pk in latest_hardware and latest_hardware[d.pk].power_watts is not None
    )
    for hw in (latest_hardware[d.pk] for d in fleet['devices'] if d.pk in latest_hardware):
        if hw.temperature_c is not None:
            current_temp_total += hw.temperature_c
            current_temp_count += 1
        if hw.fan_speed_rpm is not None:
            current_fan_speed_total += hw.fan_speed_rpm
            current_fan_speed_count += 1

    result['hardware']['current'] = {
        'avg_temperature_c': round(current_temp_total / current_temp_count, 1) if current_temp_count else None,
        'total_power_watts': _round(current_power_total, 1),
        'avg_fan_speed_rpm': round(current_fan_speed_total / current_fan_speed_count, 0) if current_fan_speed_count else None,
        'active_devices': current_power_count,
        'fleet_efficiency_j_per_th': fleet['efficiency_j_per_th'],
    }

    hw_agg = hardware_period.aggregate(
        avg_temp=Avg('temperature_c'),
        max_temp=Max('temperature_c'),
        min_temp=Min('temperature_c'),
        avg_power=Avg('power_watts'),
        max_power=Max('power_watts'),
        avg_fan_speed=Avg('fan_speed_rpm'),
        max_fan_speed=Max('fan_speed_rpm'),
        data_points=Count('id'),
    )
    result['hardware']['period'] = {
        'avg_temperature_c': _round(hw_agg['avg_temp'], 1),
        'max_temperature_c': _round(hw_agg['max_temp'], 1),
        'min_temperature_c': _round(hw_agg['min_temp'], 1),
        'avg_power_watts': _round(hw_agg['avg_power'], 1),
        'max_power_watts': _round(hw_agg['max_power'], 1),
        'avg_fan_speed_rpm': _round(hw_agg['avg_fan_speed'], 0),
        'max_fan_speed_rpm': _round(hw_agg['max_fan_speed'], 0),
        'data_points': hw_agg['data_points'] or 0,
    }

    temp_range = hw_agg['max_temp'] - hw_agg['min_temp'] if hw_agg['max_temp'] is not None else None
    avg_temp = hw_agg['avg_temp']
    device_hashrate = dict(
        mining_period.values_list('device_id').annotate(Avg('hashrate_ghs')).order_by()
    )
    device_power = dict(
        hardware_period.filter(power_watts__isnull=False)
        .values_list('device_id').annotate(Avg('power_watts')).order_by()
    )
    measured = device_hashrate.keys() & device_power.keys()
    measured_power = sum(device_power[pk] for pk in measured)
    has_hashrate = combined_avg_hashrate is not None
    result['hardware']['health'] = {
        'temperature_range_c': _round(temp_range, 1),
        'temperature_stability': None if temp_range is None else 100 - min(temp_range * 2, 100),
        'thermal_efficiency': (
            round(combined_avg_hashrate / avg_temp, 2) if has_hashrate and avg_temp else None
        ),
        'power_efficiency_gh_per_watt': (
            round(sum(device_hashrate[pk] for pk in measured) / measured_power, 2)
            if measured_power else None
        ),
    }

    if pool_stats_recent:
        result['pool']['current'] = {
            'hashrate_1m': pool_stats_recent.hashrate_1m_display,
            'hashrate_5m': pool_stats_recent.hashrate_5m_display,
            'hashrate_1hr': pool_stats_recent.hashrate_1h_display,
            'hashrate_1d': pool_stats_recent.hashrate_1d_display,
            'hashrate_7d': pool_stats_recent.hashrate_7d_display,
            'hashrate_ghs': round(pool_stats_recent.hashrate_1m_ghs or 0, 2),
            'pool_hashrate_ghs': round(pool_stats_recent.hashrate_1m_ghs or 0, 2),
            'total_shares': pool_stats_recent.shares or 0,
            'best_share': pool_stats_recent.best_share or 0,
            'workers': pool_stats_recent.workers or 0,
            'workers_active': pool_stats_recent.workers or 0,
            'network_difficulty': live_network_data(CollectorSettings.get_settings())['network_difficulty'],
        }

    pool_agg = pool_stats_period.aggregate(
        avg_hashrate=Avg('hashrate_1m_ghs'),
        max_hashrate=Max('hashrate_1m_ghs'),
        avg_workers=Avg('workers'),
        max_best_share=Max('best_share'),
    )
    result['pool']['performance'] = {
        'avg_hashrate_ghs': _round(pool_agg['avg_hashrate'], 2),
        'max_hashrate_ghs': _round(pool_agg['max_hashrate'], 2),
        'avg_workers': _round(pool_agg['avg_workers'], 1),
        'best_share_period': pool_agg['max_best_share'],
        'stale_rate': _percent(combined_shares_rejected, combined_shares_total, 1),
    }

    result['financial'] = financial_summary(
        current_hashrate_total_ghs,
        current_power_total,
        CollectorSettings.get_settings(),
    )

    # Trends: sum hashrate by hour across devices
    # Better fleet HR: sum of avg hashrate per device per hour
    per_dev_hour = (
        mining_recent.annotate(hour=TruncHour('recorded_at'))
        .values('hour', 'device_id')
        .annotate(avg_hr=Avg('hashrate_ghs'))
    )
    combined_hourly_mining = {}
    for item in per_dev_hour:
        hour_key = item['hour'].isoformat()
        bucket = combined_hourly_mining.setdefault(hour_key, {
            'hour': hour_key,
            'hashrate_ghs': 0,
            'shares': shares_by_bucket.get(int(item['hour'].timestamp()), (0, 0))[0],
        })
        bucket['hashrate_ghs'] += item['avg_hr'] or 0

    result['mining']['period']['fleet_peak_hashrate_ghs'] = _round(
        max((b['hashrate_ghs'] for b in combined_hourly_mining.values()), default=None), 2
    )

    result['trends'] = {
        'hourly_hashrate': [
            {
                'hour': data['hour'],
                'hashrate_ghs': round(data['hashrate_ghs'], 2),
                'shares': data['shares'],
            }
            for data in sorted(combined_hourly_mining.values(), key=lambda x: x['hour'])
        ],
        # Long ranges get their bucketed series from overview_trends
        'hourly_hardware': [] if bucket_hours(hours) else [
            {
                'hour': data['hour'],
                'temperature_c': _round(data['temperature_c'], 1),
                'power_watts': _round(data['power_watts'], 1),
            }
            for data in hourly_hardware(hardware_recent)
        ],
    }
    result['trends'].update(overview_trends(mining_recent, hardware_recent, hours, shares_by_bucket))

    return Response(result)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def detailed_analytics(request):
    """Analytics dashboard data from unified tables."""
    window = parse_time_window(request.query_params)
    hours, days = window.hours, window.days
    time_filter = window.as_filter()

    active_devices = Device.objects.filter(is_active=True)

    result = {
        'energy_analysis': {},
        'best_difficulty_prediction': {},
        'historical_best_shares': {},
        'device_comparison': {},
        'cost_analysis': {},
        'efficiency_trends': [],
        'predictions': {},
    }

    device_power_data = []
    mining_rows = latest_rows(DeviceMiningStats, active_devices)
    hardware_rows = latest_rows(DeviceHardwareStats, active_devices)
    fleet = current_fleet(active_devices, mining_rows, hardware_rows)
    total_hashrate_ghs = fleet['hashrate_ghs']
    for device in fleet['devices']:
        latest_hw = hardware_rows.get(device.pk)
        latest_mining = mining_rows.get(device.pk)
        if latest_hw:
            power = latest_hw.power_watts
            hashrate = latest_mining.hashrate_ghs if latest_mining else None
            device_power_data.append({
                'device_name': device.name,
                'device_type': _make_label(device.make),
                'make': device.make,
                'device_id': device.device_id,
                'power_watts': _round(power, 1),
                'hashrate_ghs': _round(hashrate, 2),
                'efficiency_w_per_gh': (
                    round(power / hashrate, 2) if power is not None and hashrate else None
                ),
                'efficiency_j_per_th': (
                    round((power / hashrate) * 1000, 2) if power is not None and hashrate else None
                ),
            })

    current_power_total = fleet['power_watts']
    power_kw = None if current_power_total is None else current_power_total / 1000

    result['energy_analysis'] = {
        'current_power_watts': _round(current_power_total, 1),
        'current_power_kw': _round(power_kw, 3),
        'devices': sorted(device_power_data, key=lambda x: x['power_watts'] or 0, reverse=True),
        'power_trend': (
            [] if bucket_hours(hours)
            else hourly_hardware(DeviceHardwareStats.objects.filter(**time_filter))
        ),
    }

    result['energy_analysis'].update(
        energy_trend(DeviceHardwareStats.objects.filter(**time_filter), hours)
    )

    total_hashrate_hs = (total_hashrate_ghs or 0) * 1e9

    all_time_best = best_device_sample()
    all_time_best_difficulty = int(all_time_best.best_difficulty) if all_time_best and all_time_best.best_difficulty else None
    all_time_best_source = _make_label(all_time_best.device.make) if all_time_best else None

    expected_hours = expected_days = None
    prob_beat_1h = prob_beat_24h = prob_beat_7d = None
    if total_hashrate_hs > 0 and all_time_best_difficulty:
        TWO_POW_32 = 4294967296
        expected_seconds = (all_time_best_difficulty * TWO_POW_32) / total_hashrate_hs
        expected_hours = expected_seconds / 3600
        expected_days = expected_hours / 24
        lambda_rate = total_hashrate_hs / (all_time_best_difficulty * TWO_POW_32)
        prob_beat_1h = min(max(1 - math.exp(-3600 * lambda_rate), 0), 1)
        prob_beat_24h = min(max(1 - math.exp(-86400 * lambda_rate), 0), 1)
        prob_beat_7d = min(max(1 - math.exp(-604800 * lambda_rate), 0), 1)
    elif total_hashrate_ghs is not None and all_time_best_difficulty:
        prob_beat_1h = prob_beat_24h = prob_beat_7d = 0

    recent_bests = (
        DeviceMiningStats.objects.filter(**time_filter)
        .filter(
            Q(best_difficulty__isnull=False, best_difficulty__gt=0)
            | Q(best_session_difficulty__isnull=False, best_session_difficulty__gt=0)
        )
        .annotate(day=TruncDay('recorded_at'))
        .values('day', 'device__make', 'device__name')
        .annotate(
            max_best_ever=Max('best_difficulty'),
            max_best_session=Max('best_session_difficulty'),
        )
        .order_by('day')
    )
    daily_bests = {}
    for item in recent_bests:
        day_key = item['day'].isoformat()
        make_label = _make_label(item['device__make'])
        best_ever = item['max_best_ever'] or 0
        best_session = item['max_best_session'] or best_ever
        if day_key not in daily_bests or best_ever > daily_bests[day_key]['best_difficulty']:
            daily_bests[day_key] = {
                'date': day_key,
                'best_difficulty': best_ever,
                'best_session_difficulty': best_session,
                'device_name': item['device__name'],
                'device_type': make_label,
            }
        elif day_key in daily_bests and best_session > daily_bests[day_key].get('best_session_difficulty', 0):
            daily_bests[day_key]['best_session_difficulty'] = best_session

    result['best_difficulty_prediction'] = {
        'current_hashrate_ghs': _round(total_hashrate_ghs, 2),
        'current_hashrate_ths': None if total_hashrate_ghs is None else round(total_hashrate_ghs / 1000, 4),
        'all_time_best_difficulty': all_time_best_difficulty,
        'all_time_best_formatted': (
            _format_difficulty(all_time_best_difficulty) if all_time_best_difficulty else None
        ),
        'all_time_best_timestamp': all_time_best.recorded_at.isoformat() if all_time_best else None,
        'expected_time_to_beat': {
            'hours': _round(expected_hours, 1),
            'days': _round(expected_days, 1),
            'formatted': None if expected_hours is None else _format_time_duration(expected_hours),
        },
        'probability_to_beat_current_best': {
            '1_hour': None if prob_beat_1h is None else round(prob_beat_1h * 100, 4),
            '24_hours': None if prob_beat_24h is None else round(prob_beat_24h * 100, 4),
            '7_days': None if prob_beat_7d is None else round(prob_beat_7d * 100, 4),
        },
        'expected_best_difficulty': {
            '1_day': 0,
            '7_days': 0,
            '30_days': 0,
            '1_day_formatted': '0',
            '7_days_formatted': '0',
            '30_days_formatted': '0',
        },
        'daily_best_shares': sorted(daily_bests.values(), key=lambda x: x['date']),
    }

    unique_bests = (
        DeviceMiningStats.objects.filter(best_difficulty__isnull=False, best_difficulty__gt=0)
        .values('device__name', 'device__make', 'best_difficulty')
        .annotate(first_timestamp=Min('recorded_at'), hashrate=Avg('hashrate_ghs'))
        .order_by('-best_difficulty')[:40]
    )
    top_shares = []
    seen = set()
    for share in unique_bests:
        key = (share['device__name'], share['best_difficulty'])
        if key in seen:
            continue
        seen.add(key)
        top_shares.append({
            'difficulty': share['best_difficulty'],
            'difficulty_formatted': _format_difficulty(share['best_difficulty']),
            'device_name': share['device__name'],
            'device_type': _make_label(share['device__make']),
            'make': share['device__make'],
            'timestamp': share['first_timestamp'].isoformat() if share['first_timestamp'] else None,
            'hashrate_at_time': round(share['hashrate'] or 0, 2),
        })
    top_shares = sorted(top_shares, key=lambda x: x['difficulty'], reverse=True)[:10]

    result['historical_best_shares'] = {'top_10': top_shares}

    settings = CollectorSettings.get_settings()
    kwh_price = settings_rate(settings)
    energy_currency = settings.energy_currency
    show_revenue = settings.show_revenue_stats
    network_data = live_network_data(settings)
    btc_price = network_data['btc_price']
    network_hashrate_ehs = network_data['network_hashrate_ehs']

    daily_kwh = None if power_kw is None else power_kw * 24
    monthly_kwh = None if daily_kwh is None else daily_kwh * 30
    yearly_kwh = None if daily_kwh is None else daily_kwh * 365
    daily_cost = None if daily_kwh is None else daily_kwh * kwh_price
    monthly_cost = None if monthly_kwh is None else monthly_kwh * kwh_price
    yearly_cost = None if yearly_kwh is None else yearly_kwh * kwh_price

    daily_btc = monthly_btc = yearly_btc = None
    daily_revenue = monthly_revenue = yearly_revenue = None
    if show_revenue:
        daily_btc = expected_btc_per_day(total_hashrate_ghs, network_hashrate_ehs)
        if daily_btc is not None:
            monthly_btc = daily_btc * 30
            yearly_btc = daily_btc * 365
            if btc_price is not None:
                daily_revenue = daily_btc * btc_price
                monthly_revenue = monthly_btc * btc_price
                yearly_revenue = yearly_btc * btc_price

    def _minus(a, b):
        return None if a is None or b is None else round(a - b, 4)

    # Revenue is in USD; a cost in another currency cannot be subtracted from it
    usd_cost = energy_currency == 'USD'
    comparable_daily_cost = daily_cost if usd_cost else None

    def _btc_text(value, digits=10):
        return None if value is None else f"{value:.{digits}f}"

    result['cost_analysis'] = {
        'settings': {
            'energy_rate': kwh_price,
            'two_rates': settings.energy_second_rate_enabled,
            'energy_currency': energy_currency,
            'show_revenue_stats': show_revenue,
        },
        'network_data': network_data,
        'energy_consumption': {
            'current_power_watts': _round(current_power_total, 1),
            'current_power_kw': _round(power_kw, 3),
            'daily_kwh': _round(daily_kwh, 2),
            'monthly_kwh': _round(monthly_kwh, 2),
            'yearly_kwh': _round(yearly_kwh, 2),
        },
        'energy_costs': {
            'kwh_price': kwh_price,
            'currency': energy_currency,
            'daily_cost': _round(daily_cost, 2),
            'monthly_cost': _round(monthly_cost, 2),
            'yearly_cost': _round(yearly_cost, 2),
        },
    }
    if show_revenue:
        result['cost_analysis']['mining_revenue'] = {
            'revenue_currency': 'USD',
            'btc_price': btc_price,
            'daily_btc': _btc_text(daily_btc),
            'monthly_btc': _btc_text(monthly_btc),
            'yearly_btc': _btc_text(yearly_btc),
            'daily_revenue': _round(daily_revenue, 4),
            'monthly_revenue': _round(monthly_revenue, 4),
            'yearly_revenue': _round(yearly_revenue, 4),
        }
        result['cost_analysis']['profitability'] = {
            'daily_profit': _minus(daily_revenue, comparable_daily_cost),
            'monthly_profit': _minus(monthly_revenue, monthly_cost if usd_cost else None),
            'yearly_profit': _minus(yearly_revenue, yearly_cost if usd_cost else None),
            'is_profitable': (
                None if daily_revenue is None or comparable_daily_cost is None
                else daily_revenue > comparable_daily_cost
            ),
            'break_even_btc_price': (
                round(comparable_daily_cost / daily_btc, 2)
                if comparable_daily_cost is not None and daily_btc else None
            ),
        }
        result['cost_analysis']['efficiency_metrics'] = {
            'cost_per_gh_per_day': (
                round(daily_cost / total_hashrate_ghs, 4)
                if daily_cost is not None and total_hashrate_ghs else None
            ),
            'btc_per_kwh': _btc_text(daily_btc / daily_kwh, 12) if daily_btc is not None and daily_kwh else None,
            'sats_per_kwh': (
                round((daily_btc * 100000000) / daily_kwh, 4)
                if daily_btc is not None and daily_kwh else None
            ),
        }
        result['cost_analysis']['assumptions'] = {
            'network_hashrate_ehs': network_hashrate_ehs,
            'btc_per_block': BLOCK_SUBSIDY_BTC,
            'blocks_per_day': BLOCKS_PER_DAY,
        }

    device_stats = []
    for device in active_devices:
        latest_mining = DeviceMiningStats.objects.filter(device=device).first()
        latest_hw = DeviceHardwareStats.objects.filter(device=device).first()
        device_best = (
            DeviceMiningStats.objects.filter(device=device, best_difficulty__isnull=False, best_difficulty__gt=0)
            .order_by('-best_difficulty')
            .first()
        )
        if latest_mining and latest_hw:
            device_stats.append({
                'device_name': device.name,
                'device_type': _make_label(device.make),
                'make': device.make,
                'device_id': device.device_id,
                'is_active': device.is_active,
                'last_seen_at': device.last_seen_at,
                'error_message': device.error_message,
                'hashrate_ghs': _round(latest_mining.hashrate_ghs, 2),
                'power_watts': _round(latest_hw.power_watts, 1),
                'temperature_c': _round(latest_hw.temperature_c, 1),
                'efficiency_j_per_th': _round(latest_hw.efficiency_j_per_th or None, 2),
                'best_difficulty': device_best.best_difficulty if device_best else None,
                'best_difficulty_formatted': (
                    _format_difficulty(device_best.best_difficulty) if device_best else None
                ),
                'uptime_hours': round((latest_mining.uptime_seconds or 0) / 3600, 1),
                'shares_accepted': latest_mining.shares_accepted or 0,
                'shares_rejected': latest_mining.shares_rejected or 0,
            })

    result['device_comparison'] = {
        'devices': sorted(device_stats, key=lambda x: x['hashrate_ghs'] or 0, reverse=True),
        'total_devices': len(device_stats),
    }

    daily_efficiency = (
        DeviceHardwareStats.objects.filter(**time_filter)
        .annotate(day=TruncDay('recorded_at'))
        .values('day')
        .annotate(
            avg_efficiency=Avg('efficiency_j_per_th', filter=Q(efficiency_j_per_th__gt=0)),
            avg_power=Avg('power_watts'),
            avg_temp=Avg('temperature_c'),
        )
        .order_by('day')
    )
    result['efficiency_trends'] = [
        {
            'date': item['day'].isoformat(),
            'avg_efficiency_j_per_th': _round(item['avg_efficiency'], 2),
            'avg_power_watts': _round(item['avg_power'], 1),
            'avg_temperature_c': _round(item['avg_temp'], 1),
        }
        for item in daily_efficiency
    ]

    result['predictions'] = {
        'all_time_best_source': all_time_best_source,
    }

    return Response(result)

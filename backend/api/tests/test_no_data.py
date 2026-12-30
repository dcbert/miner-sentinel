"""Analytics report null, not 0, for values that have no data."""
import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import CollectorSettings, Device, DeviceHardwareStats, DeviceMiningStats

OVERVIEW_NULLS = {
    ('mining', 'current'): [
        'total_hashrate_ghs', 'total_hashrate_ths', 'total_shares_accepted', 'total_shares_rejected',
        'rejection_rate', 'acceptance_rate', 'best_share_difficulty',
    ],
    ('mining', 'period'): [
        'avg_hashrate_ghs', 'max_hashrate_ghs', 'min_hashrate_ghs', 'hashrate_stability',
        'total_shares_accepted', 'total_shares_rejected', 'total_shares', 'best_share_difficulty',
    ],
    ('mining', 'efficiency'): [
        'shares_per_hour', 'shares_per_day', 'rejection_rate', 'best_share_ever', 'avg_efficiency',
    ],
    ('hardware', 'current'): ['avg_temperature_c', 'total_power_watts', 'avg_fan_speed_rpm'],
    ('hardware', 'period'): [
        'avg_temperature_c', 'max_temperature_c', 'min_temperature_c', 'avg_power_watts',
        'max_power_watts', 'avg_fan_speed_rpm', 'max_fan_speed_rpm',
    ],
    ('hardware', 'health'): [
        'temperature_range_c', 'temperature_stability', 'thermal_efficiency',
        'power_efficiency_gh_per_watt',
    ],
    ('pool', 'performance'): [
        'avg_hashrate_ghs', 'max_hashrate_ghs', 'avg_workers', 'best_share_period', 'stale_rate',
    ],
}


@pytest.fixture
def auth_client(db):
    client = APIClient()
    client.force_authenticate(user=User.objects.create_user(username='nodata', password='test-only-123'))
    return client


@pytest.fixture
def bitaxe_device(db):
    return Device.objects.create(
        make=Device.MAKE_BITAXE, device_id='bitaxe-zero', name='Zero Bitaxe', ip_address='10.0.0.8',
        last_seen_at=timezone.now(),
    )


@pytest.fixture(params=['no_devices', 'offline_only'])
def empty_fleet(request, db):
    if request.param == 'offline_only':
        for make in (Device.MAKE_BITAXE, Device.MAKE_AVALON):
            Device.objects.create(
                make=make, device_id=f'off-{make}', name=f'Off {make}', ip_address='10.0.0.9',
                is_active=True, error_message='Connection refused',
            )


@pytest.mark.django_db
def test_overview_without_data_is_null(auth_client, empty_fleet):
    data = auth_client.get('/api/overview/analytics/').data

    got = {
        f'{section}.{group}.{key}': data[section][group][key]
        for (section, group), keys in OVERVIEW_NULLS.items()
        for key in keys
    }
    assert {k: v for k, v in got.items() if v is not None} == {}

    financial = data['financial']
    assert [k for k, v in financial.items() if k != 'assumptions' and v is not None] == []


@pytest.mark.django_db
def test_detailed_without_data_is_null(auth_client, empty_fleet):
    CollectorSettings.objects.filter(pk=CollectorSettings.get_settings().pk).update(show_revenue_stats=True)
    data = auth_client.get('/api/analytics/detailed/').data

    prediction = data['best_difficulty_prediction']
    assert prediction['current_hashrate_ghs'] is None
    assert prediction['all_time_best_difficulty'] is None
    assert prediction['all_time_best_formatted'] is None
    assert prediction['expected_time_to_beat'] == {'hours': None, 'days': None, 'formatted': None}
    assert set(prediction['probability_to_beat_current_best'].values()) == {None}

    cost = data['cost_analysis']
    assert data['energy_analysis']['current_power_watts'] is None
    assert cost['energy_consumption']['daily_kwh'] is None
    assert cost['energy_costs']['daily_cost'] is None
    assert cost['mining_revenue']['daily_btc'] is None
    assert cost['mining_revenue']['daily_revenue'] is None
    assert cost['profitability']['daily_profit'] is None
    assert cost['profitability']['is_profitable'] is None
    assert cost['efficiency_metrics']['sats_per_kwh'] is None


@pytest.mark.django_db
def test_a_measured_zero_stays_zero(auth_client, bitaxe_device):
    now = timezone.now()
    DeviceMiningStats.objects.create(
        device=bitaxe_device, recorded_at=now, hashrate_ghs=0, shares_accepted=0, shares_rejected=0,
    )
    DeviceHardwareStats.objects.create(
        device=bitaxe_device, recorded_at=now, temperature_c=0, power_watts=0,
    )

    data = auth_client.get('/api/overview/analytics/').data

    assert data['mining']['current']['total_hashrate_ghs'] == 0
    assert data['mining']['current']['total_shares_accepted'] == 0
    assert data['mining']['current']['acceptance_rate'] is None
    assert data['mining']['period']['max_hashrate_ghs'] == 0
    assert data['hardware']['current']['avg_temperature_c'] == 0
    assert data['hardware']['current']['total_power_watts'] == 0
    assert data['hardware']['period']['avg_temperature_c'] == 0
    assert data['hardware']['health']['power_efficiency_gh_per_watt'] is None

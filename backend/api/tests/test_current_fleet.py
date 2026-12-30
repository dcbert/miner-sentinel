"""Offline and disabled miners do not count in current hashrate, power, efficiency and cost."""
from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import CollectorSettings, Device, DeviceHardwareStats, DeviceMiningStats


@pytest.fixture
def client(db):
    user = User.objects.create_user(username='u', password='p')
    api = APIClient()
    api.force_authenticate(user=user)
    return api


def _miner(device_id, *, hashrate, power, seen_minutes_ago=1, is_active=True):
    now = timezone.now()
    device = Device.objects.create(
        device_id=device_id, name=device_id, make='bitaxe', protocol='http_axeos',
        ip_address='192.0.2.10', is_active=is_active,
        last_seen_at=now - timedelta(minutes=seen_minutes_ago),
    )
    DeviceMiningStats.objects.create(device=device, recorded_at=now, hashrate_ghs=hashrate, best_difficulty=1e6)
    DeviceHardwareStats.objects.create(device=device, recorded_at=now, temperature_c=50, power_watts=power)


@pytest.mark.django_db
def test_offline_and_disabled_miners_do_not_count(client):
    settings = CollectorSettings.get_settings()
    settings.energy_rate = 0.5
    settings.save()
    _miner('on', hashrate=1000.0, power=20.0)
    _miner('gone', hashrate=3000.0, power=200.0, seen_minutes_ago=120)
    _miner('off', hashrate=3000.0, power=200.0, is_active=False)

    overview = client.get('/api/overview/analytics/').data
    assert overview['mining']['current']['total_hashrate_ghs'] == 1000.0
    assert overview['hardware']['current']['total_power_watts'] == 20.0
    assert overview['hardware']['current']['fleet_efficiency_j_per_th'] == 20.0
    assert overview['financial']['energy_cost_per_day_usd'] == 0.24

    detailed = client.get('/api/analytics/detailed/').data
    assert detailed['energy_analysis']['current_power_watts'] == 20.0
    assert [d['device_id'] for d in detailed['energy_analysis']['devices']] == ['on']
    assert detailed['best_difficulty_prediction']['current_hashrate_ghs'] == 1000.0
    assert detailed['cost_analysis']['energy_costs']['daily_cost'] == 0.24
    assert {d['device_id'] for d in detailed['device_comparison']['devices']} == {'on', 'gone'}


@pytest.mark.django_db
def test_no_online_miner_gives_null_not_zero(client):
    _miner('gone', hashrate=3000.0, power=200.0, seen_minutes_ago=120)

    overview = client.get('/api/overview/analytics/').data
    assert overview['mining']['current']['total_hashrate_ghs'] is None
    assert overview['mining']['current']['total_hashrate_ths'] is None
    assert overview['hardware']['current']['total_power_watts'] is None
    assert overview['hardware']['current']['fleet_efficiency_j_per_th'] is None
    assert overview['financial']['energy_cost_per_day_usd'] is None
    assert overview['financial']['expected_btc_per_day'] is None

    detailed = client.get('/api/analytics/detailed/').data
    assert detailed['energy_analysis']['current_power_watts'] is None
    assert detailed['best_difficulty_prediction']['current_hashrate_ghs'] is None
    assert detailed['cost_analysis']['energy_costs']['daily_cost'] is None


@pytest.mark.django_db
def test_current_temperature_and_fan_leave_out_offline_miners(client):
    _miner('on', hashrate=1000.0, power=20.0)
    _miner('gone', hashrate=3000.0, power=200.0, seen_minutes_ago=120)
    DeviceHardwareStats.objects.filter(device__device_id='on').update(fan_speed_rpm=3000)
    DeviceHardwareStats.objects.filter(device__device_id='gone').update(temperature_c=90, fan_speed_rpm=9000)
    DeviceMiningStats.objects.update(shares_accepted=10, shares_rejected=0)

    current = client.get('/api/overview/analytics/').data
    assert current['hardware']['current']['avg_temperature_c'] == 50.0
    assert current['hardware']['current']['avg_fan_speed_rpm'] == 3000
    assert current['mining']['current']['total_shares_accepted'] == 20

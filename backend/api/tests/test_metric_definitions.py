"""Best share, hashrate and efficiency have one definition across endpoints."""
from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import Device, DeviceHardwareStats, DeviceMiningStats, PoolStats


@pytest.fixture
def auth_client(db):
    user = User.objects.create_user(username='u', password='p')
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _device(device_id, *, is_active=True):
    return Device.objects.create(
        device_id=device_id, name=device_id.upper(), make='bitaxe', protocol='http_axeos',
        ip_address='10.0.0.1', is_active=is_active,
        last_seen_at=timezone.now(),
    )


def _sample(device, *, minutes_ago=0, hashrate=1000.0, power=20.0, best=None):
    at = timezone.now() - timedelta(minutes=minutes_ago)
    DeviceMiningStats.objects.create(
        device=device, recorded_at=at, hashrate_ghs=hashrate, shares_accepted=1,
        shares_rejected=0, uptime_seconds=1, best_difficulty=best,
    )
    DeviceHardwareStats.objects.create(
        device=device, recorded_at=at, temperature_c=50, power_watts=power,
    )
    return at


@pytest.mark.django_db
def test_best_share_is_the_same_on_every_endpoint(auth_client):
    holder = _device('old-best', is_active=False)
    first_seen = _sample(holder, minutes_ago=30, best=5000.0)
    _sample(holder, minutes_ago=20, best=5000.0)
    # A rebooted miner reports a lower value than it did before
    rebooted = _device('rebooted')
    _sample(rebooted, minutes_ago=25, best=900.0)
    _sample(rebooted, best=10.0)
    PoolStats.objects.create(
        pool_type='ckpool', pool_address='addr', recorded_at=timezone.now(),
        best_share=300.0, best_ever=7000.0,
    )

    summary = auth_client.get('/api/metrics/best-share/').data
    assert summary['device']['difficulty'] == 5000.0
    assert summary['device']['device_id'] == 'old-best'
    assert summary['device']['recorded_at'] == first_seen.isoformat()
    assert summary['pool']['difficulty'] == 7000.0
    assert summary['pool']['pool_type'] == 'ckpool'

    overview = auth_client.get('/api/overview/analytics/').data
    assert overview['best_share'] == summary
    assert overview['mining']['current']['best_share_timestamp'] == first_seen.isoformat()

    detailed = auth_client.get('/api/analytics/detailed/').data
    prediction = detailed['best_difficulty_prediction']
    assert prediction['all_time_best_difficulty'] == 5000
    assert prediction['all_time_best_timestamp'] == first_seen.isoformat()

    details = auth_client.get('/api/devices/bitaxe/rebooted/details/').data
    assert details['best_share']['difficulty'] == 900.0


@pytest.mark.django_db
def test_best_share_without_data(auth_client):
    assert auth_client.get('/api/metrics/best-share/').data == {'device': None, 'pool': None}


@pytest.mark.django_db
def test_best_share_requires_login():
    assert APIClient().get('/api/metrics/best-share/').status_code in (401, 403)


@pytest.mark.django_db
def test_fleet_efficiency_is_total_power_over_total_hashrate(auth_client):
    _sample(_device('a'), hashrate=1000.0, power=20.0)
    _sample(_device('b'), hashrate=3000.0, power=40.0)
    # No hashrate reading: counting its power would inflate J/TH
    _sample(_device('idle'), hashrate=0.0, power=5.0)

    data = auth_client.get('/api/overview/analytics/').data
    assert data['hardware']['current']['fleet_efficiency_j_per_th'] == 15.0
    # Legacy GH/W field: fleet hashrate over fleet power, not over one miner's mean power
    assert data['hardware']['health']['power_efficiency_gh_per_watt'] == round(4000 / 65, 2)


@pytest.mark.django_db
def test_fleet_efficiency_missing_without_readings(auth_client):
    data = auth_client.get('/api/overview/analytics/').data
    assert data['hardware']['current']['fleet_efficiency_j_per_th'] is None


@pytest.mark.django_db
def test_peak_hashrate_is_a_fleet_value(auth_client):
    _sample(_device('a'), hashrate=1000.0)
    _sample(_device('b'), hashrate=3000.0)

    period = auth_client.get('/api/overview/analytics/').data['mining']['period']
    assert period['fleet_peak_hashrate_ghs'] == 4000.0
    assert period['max_hashrate_ghs'] == 3000.0


@pytest.mark.django_db
def test_combined_hashrate_counts_miners_without_hardware_samples(auth_client):
    _sample(_device('a'), hashrate=1000.0)
    DeviceMiningStats.objects.create(
        device=_device('b'), recorded_at=timezone.now(), hashrate_ghs=500.0,
    )

    data = auth_client.get('/api/analytics/detailed/').data
    assert data['best_difficulty_prediction']['current_hashrate_ghs'] == 1500.0


@pytest.mark.django_db
def test_hashrate_stability_ignores_how_full_an_hour_is(auth_client):
    hour = timezone.now().replace(minute=0, second=0, microsecond=0)
    now = timezone.now()
    for device in (_device('one'), _device('two')):
        # Three samples in one hour, one in the next, at the same hashrate
        for at in (hour - timedelta(minutes=50), hour - timedelta(minutes=30),
                   hour - timedelta(minutes=10), now):
            _sample(device, minutes_ago=(now - at).total_seconds() / 60)

    overview = auth_client.get('/api/overview/analytics/').data
    assert overview['mining']['period']['hashrate_stability'] == 100.0

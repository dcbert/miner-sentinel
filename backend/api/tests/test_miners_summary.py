"""GET /api/miners/summary/: fleet totals and the latest reading of every miner."""
from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
)

URL = '/api/miners/summary/'


@pytest.fixture(autouse=True)
def _empty_cache():
    cache.clear()


@pytest.fixture
def client(db):
    user = User.objects.create_user(username='u', password='p')
    api = APIClient()
    api.force_authenticate(user=user)
    return api


def _device(device_id, *, seen_minutes_ago=1, is_active=True, error=None):
    seen = None if seen_minutes_ago is None else timezone.now() - timedelta(minutes=seen_minutes_ago)
    return Device.objects.create(
        device_id=device_id, name=device_id.title(), make='bitaxe', protocol='http_axeos',
        ip_address='192.0.2.10', is_active=is_active, last_seen_at=seen, error_message=error,
    )


def _sample(device, *, minutes_ago=1, hashrate=1000.0, power=20.0, temperature=50.0, best=None, expected=None):
    at = timezone.now() - timedelta(minutes=minutes_ago)
    DeviceMiningStats.objects.create(
        device=device, recorded_at=at, hashrate_ghs=hashrate, shares_accepted=7, best_difficulty=best,
    )
    DeviceHardwareStats.objects.create(
        device=device, recorded_at=at, temperature_c=temperature, power_watts=power,
    )
    if expected is not None:
        DeviceSystemInfo.objects.create(device=device, recorded_at=at, expected_hashrate_ghs=expected)
    return at


def _settings(**values):
    settings = CollectorSettings.get_settings()
    for key, value in values.items():
        setattr(settings, key, value)
    settings.save()


@pytest.mark.django_db
def test_requires_login():
    assert APIClient().get(URL).status_code in (401, 403)


def test_without_miners(client):
    data = client.get(URL).json()
    assert data['miners'] == []
    assert data['newest_sample_at'] is None
    assert data['fleet'] == {
        'enabled': 0, 'online': 0, 'offline': 0, 'disabled': 0,
        'hashrate_ghs': None, 'expected_hashrate_ghs': None, 'power_watts': None,
        'efficiency_j_per_th': None, 'energy_cost_per_day': None, 'energy_currency': 'USD',
    }


def test_settings_values(client):
    _settings(
        polling_interval_minutes=3, energy_currency='EUR',
        notification_rules={'temperature_high': {'threshold_c': 75}},
    )
    data = client.get(URL).json()
    assert data['polling_interval_minutes'] == 3
    assert data['temperature_limit_c'] == 75
    assert data['fleet']['energy_currency'] == 'EUR'


def test_miner_row(client):
    device = _device('garage')
    at = _sample(device, hashrate=1000.0, power=20.0, temperature=55.0, best=900.0, expected=1100.0)

    data = client.get(URL).json()
    (row,) = data['miners']
    sparkline = row.pop('sparkline')
    assert row == {
        'id': device.id, 'make': 'bitaxe', 'device_id': 'garage', 'name': 'Garage',
        'ip_address': '192.0.2.10', 'is_active': True,
        'last_seen_at': row['last_seen_at'], 'error_message': None,
        'recorded_at': at.isoformat().replace('+00:00', 'Z'),
        'hashrate_ghs': 1000.0, 'expected_hashrate_ghs': 1100.0, 'temperature_c': 55.0,
        'power_watts': 20.0, 'efficiency_j_per_th': 20.0, 'shares_accepted': 7, 'best_difficulty': 900.0,
    }
    assert row['last_seen_at'].endswith('Z')
    assert data['newest_sample_at'] == row['recorded_at']
    assert len(sparkline) == 24
    assert [v for v in sparkline if v is not None] == [1000.0]


def test_miner_without_readings(client):
    _device('new', seen_minutes_ago=None)
    (row,) = client.get(URL).json()['miners']
    for key in (
        'recorded_at', 'hashrate_ghs', 'expected_hashrate_ghs', 'temperature_c', 'power_watts',
        'efficiency_j_per_th', 'shares_accepted', 'best_difficulty', 'last_seen_at',
    ):
        assert row[key] is None, key
    assert row['sparkline'] == [None] * 24


def test_fleet_counts_and_sums_leave_out_offline_and_disabled(client):
    _settings(energy_rate=0.5)
    _sample(_device('online'), hashrate=1000.0, power=20.0, expected=1100.0)
    _sample(_device('stale', seen_minutes_ago=30), hashrate=3000.0, power=40.0, expected=3200.0)
    _sample(_device('silent', seen_minutes_ago=90), hashrate=500.0, power=100.0, expected=600.0)
    _sample(_device('broken', error='timeout'), hashrate=500.0, power=100.0, expected=600.0)
    _sample(_device('never', seen_minutes_ago=None), hashrate=500.0, power=100.0)
    _sample(_device('off', is_active=False), hashrate=500.0, power=100.0, expected=600.0)

    data = client.get(URL).json()
    assert data['fleet'] == {
        'enabled': 5, 'online': 2, 'offline': 3, 'disabled': 1,
        'hashrate_ghs': 4000.0, 'expected_hashrate_ghs': 4300.0, 'power_watts': 60.0,
        'efficiency_j_per_th': 15.0, 'energy_cost_per_day': 0.72, 'energy_currency': 'USD',
    }
    by_id = {m['device_id']: m for m in data['miners']}
    assert by_id['silent']['hashrate_ghs'] == 500.0
    assert by_id['off']['power_watts'] == 100.0


def test_no_online_miner_gives_null_not_zero(client):
    _sample(_device('silent', seen_minutes_ago=90), expected=1100.0)
    fleet = client.get(URL).json()['fleet']
    for key in ('hashrate_ghs', 'expected_hashrate_ghs', 'power_watts', 'efficiency_j_per_th',
                'energy_cost_per_day'):
        assert fleet[key] is None, key


def test_no_rate_gives_no_cost(client):
    _settings(energy_rate=0)
    _sample(_device('a'))
    assert client.get(URL).json()['fleet']['energy_cost_per_day'] is None


def test_fleet_expected_needs_a_value_from_every_hashing_miner(client):
    _sample(_device('a'), expected=1100.0)
    _sample(_device('b'))
    fleet = client.get(URL).json()['fleet']
    assert fleet['hashrate_ghs'] == 2000.0
    assert fleet['expected_hashrate_ghs'] is None


def test_newest_sample_ignores_disabled_miners(client):
    at = _sample(_device('a'), minutes_ago=30)
    _sample(_device('off', is_active=False), minutes_ago=1)
    assert client.get(URL).json()['newest_sample_at'] == at.isoformat().replace('+00:00', 'Z')


def test_sparkline_has_hourly_averages_oldest_first(client):
    device = _device('a')
    hour = timezone.now().replace(minute=0, second=0, microsecond=0)
    for at, hashrate in (
        (hour - timedelta(hours=2), 100.0),
        (hour - timedelta(hours=2) + timedelta(minutes=30), 300.0),
        (hour - timedelta(hours=23), 50.0),
        (hour - timedelta(hours=24), 9999.0),
    ):
        DeviceMiningStats.objects.create(device=device, recorded_at=at, hashrate_ghs=hashrate)

    sparkline = client.get(URL).json()['miners'][0]['sparkline']
    assert sparkline[0] == 50.0
    assert sparkline[21] == 200.0
    assert sparkline.count(None) == 22


def test_best_difficulty_survives_a_miner_reset(client):
    device = _device('a')
    _sample(device, minutes_ago=60 * 48, best=5000.0)
    _sample(device, best=10.0)
    assert client.get(URL).json()['miners'][0]['best_difficulty'] == 5000.0
    # A new record shows at once, although the history maximum is cached
    _sample(device, minutes_ago=0, best=8000.0)
    assert client.get(URL).json()['miners'][0]['best_difficulty'] == 8000.0


def test_query_count_does_not_grow_with_miners(client):
    def count():
        cache.clear()
        with CaptureQueriesContext(connection) as queries:
            assert client.get(URL).status_code == 200
        return len(queries)

    _sample(_device('a'), expected=1.0, best=1.0)
    CollectorSettings.get_settings()
    one = count()
    for n in range(12):
        _sample(_device(f'm{n}'), expected=1.0, best=1.0)
    assert count() == one
    assert one <= 8

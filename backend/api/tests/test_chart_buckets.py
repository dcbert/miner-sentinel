"""Bucketed chart series for long time ranges."""
from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.chart_buckets import bucket_hours
from api.models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    PoolStats,
)


@pytest.fixture
def client(db):
    api = APIClient()
    api.force_authenticate(user=User.objects.create_user(username='bucket-user', password='p'))
    return api


@pytest.fixture
def base():
    """An hour that started three days ago, so it sits inside 7, 30 and 90 day windows."""
    return (timezone.now() - timedelta(days=3)).replace(minute=0, second=0, microsecond=0)


def make_device(name):
    return Device.objects.create(
        device_id=name, name=name, make=Device.MAKE_BITAXE,
        protocol=Device.PROTOCOL_HTTP_AXEOS, ip_address='10.0.0.1', is_active=True,
    )


def sample(device, at, hashrate, temp=50.0, power=10.0, shares=1):
    DeviceMiningStats.objects.create(device=device, recorded_at=at, hashrate_ghs=hashrate, shares_accepted=shares)
    DeviceHardwareStats.objects.create(device=device, recorded_at=at, temperature_c=temp, power_watts=power)


@pytest.mark.parametrize('hours,expected', [
    (1, None), (48, None), (49, 1), (168, 1), (336, 1), (337, 4), (720, 4), (1080, 4), (1081, 24), (2160, 24),
])
def test_bucket_rule(hours, expected):
    assert bucket_hours(hours) == expected


def test_device_details_long_range_returns_avg_min_max(client, base):
    device = make_device('a')
    for minute, hashrate, temp in ((1, 100, 40), (21, 200, 50), (41, 600, 60)):
        sample(device, base + timedelta(minutes=minute), hashrate, temp=temp)

    data = client.get(f'/api/devices/bitaxe/{device.device_id}/details/?hours=168').data

    assert data['bucket_hours'] == 1
    (point,) = data['hashrate_trend_24h']
    assert point['recorded_at'] == base
    assert (point['hashrate_ghs'], point['hashrate_ghs_min'], point['hashrate_ghs_max']) == (300, 100, 600)
    assert point['shares_accepted'] == 1
    (hw,) = data['temperature_trend_24h']
    assert (hw['temperature_c'], hw['temperature_c_min'], hw['temperature_c_max']) == (50, 40, 60)


def test_device_details_short_range_stays_raw(client):
    device = make_device('a')
    for minute in (1, 2):
        sample(device, timezone.now() - timedelta(minutes=minute), 100)

    data = client.get(f'/api/devices/bitaxe/{device.device_id}/details/?hours=24').data

    assert data['bucket_hours'] is None
    assert len(data['hashrate_trend_24h']) == 2
    assert 'hashrate_ghs_min' not in data['hashrate_trend_24h'][0]


def test_pool_trend_long_range(client, base):
    for minute, hashrate in ((1, 100.0), (90, 300.0)):
        PoolStats.objects.create(
            pool_type='ckpool', pool_address='addr', recorded_at=base.replace(hour=0) + timedelta(minutes=minute),
            hashrate_1m_ghs=hashrate, hashrate_1d_ghs=hashrate, shares=int(hashrate), workers=2,
        )

    (row,) = client.get('/api/pool/hashrate_trend/?hours=720').data

    assert row['bucket_hours'] == 4
    assert (row['hashrate_1m_ghs'], row['hashrate_1m_ghs_min'], row['hashrate_1m_ghs_max']) == (200, 100, 300)
    assert row['hashrate_1m'] == '200.00G'
    assert row['shares'] == 300
    assert row['workers'] == 2

    raw = client.get('/api/pool/hashrate_trend/?hours=24').data
    assert raw == []


def test_fleet_totals_are_summed_per_step_before_averaging(client, base):
    often, rarely = make_device('often'), make_device('rarely')
    # Step 1: three samples of one device and one of the other
    for shares, minute in enumerate((1, 3, 5), start=1):
        sample(often, base + timedelta(minutes=minute), 100, temp=40, power=10, shares=shares)
    sample(rarely, base + timedelta(minutes=2), 500, temp=60, power=30)
    # Step 2
    sample(often, base + timedelta(minutes=31), 200, temp=50, power=20, shares=4)
    sample(rarely, base + timedelta(minutes=32), 600, temp=70, power=40, shares=4)

    trends = client.get('/api/overview/analytics/?hours=168').data['trends']

    assert trends['bucket_hours'] == 1
    (hashrate,) = trends['hourly_hashrate']
    assert hashrate['hour'] == base.isoformat()
    assert (hashrate['hashrate_ghs'], hashrate['hashrate_ghs_min'], hashrate['hashrate_ghs_max']) == (700, 600, 800)
    assert hashrate['shares'] == 6
    (hw,) = trends['hourly_hardware']
    assert (hw['power_watts'], hw['power_watts_min'], hw['power_watts_max']) == (50, 40, 60)
    assert (hw['temperature_c'], hw['temperature_c_min'], hw['temperature_c_max']) == (55, 50, 60)

    energy = client.get('/api/analytics/detailed/?hours=168').data['energy_analysis']
    assert energy['bucket_hours'] == 1
    assert energy['power_trend'] == trends['hourly_hardware']


def test_fleet_step_follows_the_polling_interval(client, base):
    CollectorSettings.objects.create(polling_interval_minutes=15)
    first, second = make_device('a'), make_device('b')
    sample(first, base + timedelta(minutes=1), 100)
    sample(second, base + timedelta(minutes=16), 300)

    (point,) = client.get('/api/overview/analytics/?hours=168').data['trends']['hourly_hashrate']

    assert (point['hashrate_ghs_min'], point['hashrate_ghs_max']) == (400, 400)


def test_overview_short_range_is_hourly_without_min_max(client):
    sample(make_device('a'), timezone.now() - timedelta(minutes=1), 100)

    trends = client.get('/api/overview/analytics/?hours=24').data['trends']

    assert trends['bucket_hours'] == 1
    assert 'hashrate_ghs_min' not in trends['hourly_hashrate'][0]

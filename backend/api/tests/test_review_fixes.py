"""Analytics, network data, settings and Activity edge cases."""
from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import (
    AlertEvent,
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    PoolStats,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def client():
    api = APIClient()
    api.force_authenticate(user=User.objects.create_superuser(username='review', password='test-only-123'))
    return api


@pytest.fixture
def hour():
    """Start of an hour two hours ago, so samples a few minutes later share one bucket."""
    return (timezone.now() - timedelta(hours=2)).replace(minute=0, second=0, microsecond=0)


def make_device(name):
    return Device.objects.create(
        device_id=name, name=name, make=Device.MAKE_BITAXE,
        protocol=Device.PROTOCOL_HTTP_AXEOS, ip_address='10.0.0.1', is_active=True,
        last_seen_at=timezone.now(),
    )


def mining(device, at, hashrate=1000.0, accepted=0, rejected=0):
    DeviceMiningStats.objects.create(
        device=device, recorded_at=at, hashrate_ghs=hashrate,
        shares_accepted=accepted, shares_rejected=rejected,
    )


def hardware(device, at, **values):
    DeviceHardwareStats.objects.create(device=device, recorded_at=at, **values)


def overview(client, query=''):
    return client.get(f'/api/overview/analytics/{query}').data


def detailed(client, query=''):
    return client.get(f'/api/analytics/detailed/{query}').data


def live_network(**settings):
    CollectorSettings.get_settings()
    CollectorSettings.objects.filter(pk=1).update(
        cached_btc_price=80000, cached_network_hashrate=900, cached_network_difficulty=1,
        network_data_updated_at=timezone.now(), show_revenue_stats=True, **settings,
    )


def test_no_profit_verdict_in_another_currency(client, hour):
    device = make_device('a')
    mining(device, hour, hashrate=9000)
    hardware(device, hour, power_watts=100)
    live_network(energy_currency='EUR')

    cost = detailed(client)['cost_analysis']

    assert cost['mining_revenue']['revenue_currency'] == 'USD'
    assert cost['mining_revenue']['daily_revenue'] > 0
    assert cost['energy_costs']['daily_cost'] > 0
    assert set(cost['profitability'].values()) == {None}


@pytest.mark.parametrize('query', ['', '?hours=48'])
def test_short_range_trends_ignore_missing_readings(client, hour, query):
    a, b = make_device('a'), make_device('b')
    hardware(a, hour, temperature_c=60, power_watts=10)
    hardware(b, hour)
    hardware(b, hour - timedelta(hours=1))

    for trend in (overview(client, query)['trends']['hourly_hardware'],
                  detailed(client, query)['energy_analysis']['power_trend']):
        empty, full = trend
        assert (empty['temperature_c'], empty['power_watts']) == (None, None)
        assert (full['temperature_c'], full['power_watts']) == (60, 10)


def test_daily_efficiency_without_readings_is_null(client, hour):
    hardware(make_device('a'), hour, efficiency_j_per_th=0)

    day = detailed(client)['efficiency_trends'][0]

    assert day['avg_efficiency_j_per_th'] is None
    assert day['avg_power_watts'] is None
    assert day['avg_temperature_c'] is None


def test_zero_efficiency_is_no_data(client, hour):
    a, b = make_device('a'), make_device('b')
    for device, value in ((a, 0), (b, 20)):
        mining(device, hour)
        hardware(device, hour, efficiency_j_per_th=value)

    data = detailed(client)

    by_name = {d['device_name']: d['efficiency_j_per_th'] for d in data['device_comparison']['devices']}
    assert by_name == {'a': None, 'b': 20}
    assert data['efficiency_trends'][0]['avg_efficiency_j_per_th'] == 20


def test_share_totals_are_counter_increases_across_reboots(client, hour):
    a, b = make_device('a'), make_device('b')
    for minute, (accepted, rejected) in enumerate([(1000, 10), (1010, 11), (4, 0), (9, 1)]):
        mining(a, hour + timedelta(minutes=minute), accepted=accepted, rejected=rejected)
    # The next hour: the difference to the previous bucket still counts
    mining(a, hour + timedelta(hours=1), accepted=19, rejected=1)
    for minute, accepted in enumerate([500, 520]):
        mining(b, hour + timedelta(minutes=minute), accepted=accepted)

    data = overview(client)

    # a: 10 + 4 (after the reset) + 5 + 10, b: 20
    assert data['mining']['period']['total_shares_accepted'] == 49
    assert data['mining']['period']['total_shares_rejected'] == 2
    assert data['mining']['period']['total_shares'] == 51
    assert data['mining']['efficiency']['shares_per_hour'] == round(49 / 24, 1)
    assert data['mining']['efficiency']['shares_per_day'] == 49
    assert data['mining']['efficiency']['rejection_rate'] == round(2 / 51 * 100, 2)
    assert data['pool']['performance']['stale_rate'] == round(2 / 51 * 100, 1)
    assert [p['shares'] for p in data['trends']['hourly_hashrate']] == [39, 10]


def test_a_reading_of_zero_is_not_a_reboot(client, hour):
    device = make_device('a')
    for minute, accepted in enumerate([1000, 0, 1003]):
        mining(device, hour + timedelta(minutes=minute), accepted=accepted)

    assert overview(client)['mining']['period']['total_shares_accepted'] == 3


def test_long_range_trend_shares_are_counter_increases(client, hour):
    device = make_device('a')
    for minute, accepted in enumerate([100, 103, 2]):
        mining(device, hour + timedelta(minutes=minute), accepted=accepted)

    trend = overview(client, '?hours=168')['trends']['hourly_hashrate']

    assert [p['shares'] for p in trend] == [5]


def test_fleet_peak_is_null_without_data(client):
    assert overview(client)['mining']['period']['fleet_peak_hashrate_ghs'] is None


def test_gh_per_watt_uses_miners_with_both_values(client, hour):
    a, b, c = make_device('a'), make_device('b'), make_device('c')
    mining(a, hour, hashrate=1000)
    hardware(a, hour, power_watts=20)
    mining(b, hour, hashrate=9000)
    hardware(b, hour)
    hardware(c, hour, power_watts=80)

    assert overview(client)['hardware']['health']['power_efficiency_gh_per_watt'] == 50


def test_overview_looks_up_the_best_sample_once(client, hour):
    mining_device = make_device('a')
    DeviceMiningStats.objects.create(device=mining_device, recorded_at=hour, best_difficulty=5)

    with CaptureQueriesContext(connection) as queries:
        data = overview(client)

    ordered_by_best = [
        q for q in queries.captured_queries
        if 'ORDER BY "device_mining_stats"."best_difficulty" DESC, ' in q['sql']
    ]
    assert len(ordered_by_best) == 1
    assert data['best_share']['device']['difficulty'] == 5


def test_pool_current_has_the_seven_day_hashrate(client, hour):
    PoolStats.objects.create(
        pool_type='ckpool', pool_address='addr', recorded_at=hour, hashrate_7d_display='1.5T',
    )

    assert overview(client)['pool']['current']['hashrate_7d'] == '1.5T'


def response(data=None, ok=True, status_code=200):
    return MagicMock(ok=ok, status_code=status_code, json=MagicMock(return_value=data))


def test_refresh_reports_non_ok_answers(client):
    with patch('requests.get', return_value=response(ok=False, status_code=429)):
        errors = client.post('/api/settings/network-data/refresh/').data['errors']

    assert len(errors) == 2
    assert all('429' in error for error in errors)


def test_values_without_a_fetch_time_are_stale(client):
    live_network()
    CollectorSettings.objects.filter(pk=1).update(network_data_updated_at=None)

    assert client.get('/api/settings/network-data/').data['stale'] is True


SENT = {'weekly_summary': {'enabled': True, 'last_sent_at': '2026-01-01T00:00:00+00:00'}}


def test_refresh_keeps_what_was_saved_while_fetching(client):
    CollectorSettings.get_settings()

    def slow_get(url, **kwargs):
        CollectorSettings.objects.filter(pk=1).update(notification_rules=SENT, energy_rate=0.5)
        return response({'bitcoin': {'usd': 80000}, 'currentHashrate': 9e20})

    with patch('requests.get', side_effect=slow_get):
        client.post('/api/settings/network-data/refresh/')

    settings = CollectorSettings.get_settings()
    assert settings.notification_rules == SENT
    assert float(settings.energy_rate) == 0.5
    assert float(settings.cached_btc_price) == 80000


@pytest.mark.parametrize('payload', [
    {'energy_rate': '0.2'},
    {'notification_rules': {'weekly_summary': {'enabled': True}}},
])
def test_settings_save_keeps_a_newer_last_sent_at(client, payload):
    before = CollectorSettings.get_settings()
    CollectorSettings.objects.filter(pk=1).update(notification_rules=SENT)

    with patch.object(CollectorSettings, 'get_settings', return_value=before):
        assert client.post('/api/settings/collector/', payload, format='json').status_code == 200

    stored = CollectorSettings.objects.get(pk=1).notification_rules
    assert stored['weekly_summary']['last_sent_at'] == SENT['weekly_summary']['last_sent_at']


def test_block_found_is_not_an_open_problem(client):
    AlertEvent.objects.create(
        event_type='block_found', severity=AlertEvent.SEVERITY_CRITICAL, message='Block found',
        fingerprint='block_found:x',
    )

    def activity(query):
        return client.get(f'/api/activity/{query}').data

    for query in ('?kind=problem', '?open=true'):
        assert activity(query)['results'] == []
    for query in ('?kind=all', '?kind=highlight', '?kind=all&event_type=block_found&open=true'):
        assert [e['event_type'] for e in activity(query)['results']] == ['block_found']
    data = activity('?kind=all')
    assert (data['open_count'], data['critical_open_count']) == (0, 0)
    assert AlertEvent.objects.get().acknowledged_at is None

from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import CollectorSettings, Device, DeviceHardwareStats, DeviceMiningStats
from api.network_data import live_network_data

pytestmark = pytest.mark.django_db

NETWORK_EHS = 900
BTC_PRICE = 80000


@pytest.fixture
def client():
    api_client = APIClient()
    api_client.force_authenticate(user=User.objects.create_user(username='net', password='x'))
    return api_client


@pytest.fixture
def miner():
    device = Device.objects.create(
        device_id='net-bitaxe',
        name='Net Bitaxe',
        make=Device.MAKE_BITAXE,
        protocol=Device.PROTOCOL_HTTP_AXEOS,
        ip_address='10.0.0.1',
        is_active=True,
        last_seen_at=timezone.now(),
    )
    DeviceMiningStats.objects.create(device=device, recorded_at=timezone.now(), hashrate_ghs=9000)
    DeviceHardwareStats.objects.create(device=device, recorded_at=timezone.now(), power_watts=100)
    return device


def response(data=None, ok=True):
    mock = MagicMock(ok=ok)
    mock.json.return_value = data
    return mock


PRICE_OK = response({'bitcoin': {'usd': BTC_PRICE}})
HASHRATE_OK = response({'currentHashrate': NETWORK_EHS * 1e18, 'currentDifficulty': 1.2e14})
FAILED = response(ok=False)


def refresh(client, price, hashrate):
    with patch('requests.get', side_effect=[price, hashrate]):
        return client.post('/api/settings/network-data/refresh/').data['data']


def age(hours):
    CollectorSettings.objects.filter(pk=1).update(
        network_data_updated_at=timezone.now() - timedelta(hours=hours)
    )


def test_refresh_caches_hashrate_in_ehs(client):
    data = refresh(client, PRICE_OK, HASHRATE_OK)
    assert data['network_hashrate_ehs'] == pytest.approx(NETWORK_EHS)
    assert float(CollectorSettings.get_settings().cached_network_hashrate) == pytest.approx(NETWORK_EHS)


def test_expected_btc_uses_the_cached_ehs(client, miner):
    refresh(client, PRICE_OK, HASHRATE_OK)
    cost = client.get('/api/analytics/detailed/').data['cost_analysis']
    # 9000 GH/s of 900 EH/s is 1e-8 of the network, over 144 blocks of 3.125 BTC
    assert float(cost['mining_revenue']['daily_btc']) == pytest.approx(1e-8 * 144 * 3.125)
    assert cost['mining_revenue']['daily_revenue'] == pytest.approx(1e-8 * 144 * 3.125 * BTC_PRICE, abs=1e-4)


def test_no_values_before_the_first_fetch(client, miner):
    data = client.get('/api/settings/network-data/').data
    assert data['btc_price'] is None
    assert data['network_hashrate_ehs'] is None
    assert data['network_difficulty'] is None
    assert data['updated_at'] is None

    cost = client.get('/api/analytics/detailed/').data['cost_analysis']
    assert cost['network_data']['network_hashrate_ehs'] is None
    assert cost['mining_revenue']['daily_btc'] is None
    assert cost['mining_revenue']['daily_revenue'] is None
    assert cost['profitability']['daily_profit'] is None
    assert cost['profitability']['is_profitable'] is None
    assert cost['energy_costs']['daily_cost'] > 0


def test_failed_fetch_does_not_set_a_fetch_time(client):
    data = refresh(client, FAILED, FAILED)
    assert data['updated_at'] is None
    assert data['btc_price'] is None


def test_defaults_saved_with_a_time_are_not_live(client):
    CollectorSettings.get_settings()
    age(0)
    data = client.get('/api/settings/network-data/').data
    assert data['btc_price'] is None
    assert data['network_hashrate_ehs'] is None
    assert data['updated_at'] is None


def test_old_value_is_stale_and_a_failed_fetch_keeps_it_so(client):
    assert refresh(client, PRICE_OK, HASHRATE_OK)['stale'] is False
    age(2)
    data = refresh(client, FAILED, FAILED)
    assert data['stale'] is True
    assert data['btc_price'] == BTC_PRICE
    assert client.get('/api/analytics/detailed/').data['cost_analysis']['network_data']['stale'] is True


def test_overview_financial_uses_live_values(client, miner):
    refresh(client, PRICE_OK, HASHRATE_OK)
    financial = client.get('/api/overview/analytics/').data['financial']
    assert financial['assumptions']['network_hashrate_ehs'] == pytest.approx(NETWORK_EHS)
    assert financial['assumptions']['btc_price_usd'] == BTC_PRICE
    assert float(financial['expected_btc_per_day']) == pytest.approx(1e-8 * 144 * 3.125)
    assert financial['roi_years'] is None


def test_overview_financial_is_empty_without_live_values(client, miner):
    financial = client.get('/api/overview/analytics/').data['financial']
    assert financial['expected_btc_per_day'] is None
    assert financial['net_profit_per_day_usd'] is None
    assert financial['assumptions']['btc_price_usd'] is None


def test_hashrate_is_shown_when_only_the_price_was_never_fetched():
    settings = CollectorSettings.get_settings()
    settings.cached_network_hashrate = 900
    settings.cached_network_difficulty = 125e12
    settings.network_data_updated_at = None
    settings.save()
    data = live_network_data(settings)
    assert data['network_hashrate_ehs'] == 900
    assert data['btc_price'] is None

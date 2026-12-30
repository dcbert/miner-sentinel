from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import AlertEvent, Device

pytestmark = pytest.mark.django_db

MINER = '/api/devices/bitaxe/b1'
ADMIN_ONLY = [
    ('post', '/api/devices/'),
    ('patch', '/api/devices/{pk}/'),
    ('put', '/api/devices/{pk}/'),
    ('delete', '/api/devices/{pk}/'),
    ('post', '/api/devices/discover/'),
    ('post', '/api/devices/test-connection/'),
    ('post', f'{MINER}/control/'),
    ('post', f'{MINER}/tune/'),
    ('post', f'{MINER}/tune/cancel/'),
    ('post', f'{MINER}/tune/revert/'),
    ('get', '/api/settings/collector/'),
    ('post', '/api/settings/collector/'),
    ('post', '/api/settings/collector/test-telegram/'),
    ('post', '/api/settings/collector/test-discord/'),
    ('post', '/api/settings/collector/test-push/'),
    ('get', '/api/users/'),
]
FOR_EVERYBODY = [
    '/api/devices/', f'{MINER}/details/', f'{MINER}/capabilities/', '/api/miners/summary/', '/api/overview/analytics/',
    '/api/analytics/detailed/', '/api/activity/', '/api/advisor/', '/api/firmware/', '/api/pool/',
]


@pytest.fixture
def device():
    return Device.objects.create(
        device_id='b1', name='Garage', make='bitaxe', protocol='http_axeos', ip_address='192.0.2.1',
        last_seen_at=timezone.now(),
    )


def client_for(**roles):
    client = APIClient()
    client.force_authenticate(User.objects.create_user(username='someone', password='x', **roles))
    return client


@pytest.fixture
def collector():
    answer = MagicMock(ok=True, status_code=200)
    answer.json.return_value = {'ok': True}
    with patch('requests.post', return_value=answer) as post, patch('requests.request', return_value=answer), \
            patch('requests.get', return_value=answer):
        yield post


@pytest.mark.parametrize('method, url', ADMIN_ONLY)
def test_a_user_cannot_change_miners_or_settings(device, collector, method, url):
    response = getattr(client_for(), method)(url.format(pk=device.pk), {'action': 'reboot'}, format='json')
    assert response.status_code == 403
    assert response.data['detail'] == 'Only an admin can do this.'
    collector.assert_not_called()
    assert Device.objects.filter(pk=device.pk).exists()


@pytest.mark.parametrize('method, url', ADMIN_ONLY)
def test_an_admin_is_not_refused(device, collector, method, url):
    client = client_for(is_superuser=True, is_staff=True)
    response = getattr(client, method)(url.format(pk=device.pk), {'action': 'reboot'}, format='json')
    assert response.status_code != 403


@pytest.mark.parametrize('url', FOR_EVERYBODY)
def test_a_user_can_see_everything(device, collector, url):
    assert client_for().get(url).status_code == 200


def test_a_failed_restart_is_open_until_a_later_one_works(device, collector):
    client = client_for(is_superuser=True)
    collector.return_value.ok, collector.return_value.status_code = False, 502
    collector.return_value.json.return_value = {'ok': False, 'error': 'No answer'}
    for _ in range(2):
        client.post(f'{MINER}/control/', {'action': 'reboot'}, format='json')
    open_problems = client.get('/api/activity/', {'open': 'true', 'kind': 'problem'}).data
    assert [e['event_type'] for e in open_problems['results']] == ['user_reboot']
    assert open_problems['open_count'] == 1

    collector.return_value.ok, collector.return_value.status_code = True, 200
    collector.return_value.json.return_value = {'ok': True}
    client.post(f'{MINER}/control/', {'action': 'reboot'}, format='json')
    assert client.get('/api/activity/', {'open': 'true', 'kind': 'problem'}).data['results'] == []
    assert AlertEvent.objects.filter(event_type='user_reboot').count() == 3

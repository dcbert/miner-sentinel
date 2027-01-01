from unittest.mock import patch

import pytest
from api.models import AlertEvent, Device, DeviceHardwareStats, DeviceSystemInfo
from api.unified_serializers import UnifiedSystemSerializer
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

MUJINA = Device.PROTOCOL_HTTP_MUJINA
URL = '/api/devices/avalon/nano'


@pytest.fixture
def client(db):
    client = APIClient()
    client.force_authenticate(user=User.objects.create_superuser(username='admin1', password='testpass123'))
    return client


@pytest.fixture
def nano(db):
    return Device.objects.create(
        device_id='nano', name='Nano', make=Device.MAKE_AVALON, protocol=Device.PROTOCOL_CGMINER_TCP,
        ip_address='192.168.1.11', port=4028, last_seen_at=timezone.now(),
    )


def add(client, **extra):
    return client.post(
        '/api/devices/',
        {'device_id': 'n1', 'device_name': 'N1', 'make': 'avalon', 'ip_address': '192.168.1.12', **extra},
        format='json',
    )


@pytest.mark.parametrize('extra, protocol, port', [
    ({}, 'cgminer_tcp', 4028),
    ({'protocol': MUJINA}, MUJINA, 80),
])
def test_add_sets_the_port_of_the_firmware(client, extra, protocol, port):
    assert add(client, **extra).status_code == 201
    device = Device.objects.get(device_id='n1')
    assert (device.protocol, device.port) == (protocol, port)


def test_changing_the_firmware_keeps_the_miner_and_moves_the_port(client, nano):
    url = f'/api/devices/{nano.pk}/'
    assert client.patch(url, {'protocol': MUJINA}, format='json').status_code == 200
    nano.refresh_from_db()
    assert (nano.device_id, nano.protocol, nano.port) == ('nano', MUJINA, 80)
    client.patch(url, {'protocol': 'cgminer_tcp'}, format='json')
    nano.refresh_from_db()
    assert nano.port == 4028


def test_other_edits_keep_a_custom_port(client, nano):
    Device.objects.filter(pk=nano.pk).update(port=5028)
    client.patch(f'/api/devices/{nano.pk}/', {'device_name': 'X', 'protocol': 'cgminer_tcp'}, format='json')
    nano.refresh_from_db()
    assert (nano.name, nano.port) == ('X', 5028)


def test_only_an_avalon_can_have_it(client):
    response = add(client, make='bitaxe', protocol=MUJINA)
    assert response.status_code == 400
    assert 'protocol' in response.data


@pytest.fixture
def mujina(nano):
    nano.protocol = MUJINA
    nano.port = 80
    nano.save()
    return nano


def control(client, action, params, result, status=200):
    with patch('requests.post') as post:
        post.return_value.ok = status < 400
        post.return_value.status_code = status
        post.return_value.json.return_value = result
        response = client.post(f'{URL}/control/', {'action': action, 'params': params}, format='json')
    return response, post


def test_capabilities(client, mujina):
    data = client.get(f'{URL}/capabilities/').data
    assert {k for k, v in data['capabilities'].items() if v} == {
        'reboot', 'fan', 'pause', 'resume', 'set_pool', 'profile',
    }
    assert data['pool_restarts'] is False
    assert 'profile' in data['confirm_actions']


def test_the_original_firmware_has_no_profile(client, nano):
    data = client.get(f'{URL}/capabilities/').data
    assert data['capabilities']['profile'] is False
    assert data['pool_restarts'] is True
    response, post = control(client, 'profile', {'profile': 'quiet'}, {'ok': True})
    assert response.status_code == 400
    post.assert_not_called()


@pytest.mark.parametrize('action', ['frequency', 'voltage', 'workmode', 'autotune'])
def test_other_actions_are_refused(client, mujina, action):
    response, post = control(client, action, {}, {'ok': True})
    assert response.status_code == 400
    post.assert_not_called()


def test_auto_tune_is_refused(client, mujina):
    with patch('requests.request') as request:
        assert client.get(f'{URL}/tune/').status_code == 400
        assert client.post(f'{URL}/tune/', {'goal': 'efficiency'}, format='json').status_code == 400
        assert client.post(f'{URL}/tune/revert/').status_code == 400
        assert client.get(f'{URL}/limits/').status_code == 400
    request.assert_not_called()


def test_profile_is_sent_and_logged(client, mujina):
    result = {'ok': True, 'action': 'profile', 'params': {'profile': 'max_hash', 'label': 'Max hash'}}
    response, post = control(client, 'profile', {'profile': 'max_hash'}, result)
    assert response.status_code == 200
    assert post.call_args.kwargs['json']['params'] == {'profile': 'max_hash'}
    event = AlertEvent.objects.get(event_type='profile_changed')
    assert event.payload['result'] == result


@pytest.mark.parametrize('status, result', [
    (200, {'ok': True, 'params': {'stratumURL': 'pool:3333', 'stratumUser': 'me'}}),
    (200, {'ok': True, 'params': {'stratumURL': 'pool:3333', 'stratumUser': 'me', 'stratumPassword': 'hunter2'}}),
    (502, {'ok': False, 'error': 'Miner did not answer'}),
])
def test_the_pool_password_is_sent_but_not_logged(client, mujina, status, result):
    params = {'stratum_url': 'pool:3333', 'stratum_user': 'me', 'stratum_password': 'hunter2'}
    _, post = control(client, 'set_pool', params, result, status)
    assert post.call_args.kwargs['json']['params'] == params
    event = AlertEvent.objects.get(event_type='pool_changed')
    assert set(event.payload) == {'action', 'success', 'result', 'error', 'user'}
    assert 'hunter2' not in f'{event.payload} {event.message}'
    if status == 200:
        assert event.payload['result']['params'] == {'stratumURL': 'pool:3333', 'stratumUser': 'me'}


def test_advisor_offers_the_fan_on_a_hot_miner(client, mujina):
    DeviceHardwareStats.objects.create(device=mujina, recorded_at=timezone.now(), temperature_c=90)
    [row] = [s for s in client.get('/api/advisor/').data['suggestions'] if s['kind'] == 'high_temp']
    assert row['actions'][0]['control'] == {'action': 'fan', 'params': {'percent': 100, 'auto': False}}


@pytest.mark.parametrize('details, shown', [
    ({'control_state': {'fan': {'mode': None, 'percent': 60}, 'profile': 'quiet', 'paused': False}},
     {'fan': {'mode': None, 'percent': 60}, 'profile': 'quiet', 'paused': False}),
    ({}, None),
    (None, None),
])
def test_control_state_is_served(mujina, details, shown):
    system = DeviceSystemInfo(device=mujina, recorded_at=timezone.now(), details=details)
    assert UnifiedSystemSerializer(system).data['control_state'] == shown


def test_a_running_tune_can_still_be_cancelled(client, nano):
    Device.objects.filter(pk=nano.pk).update(protocol=MUJINA)
    with patch('requests.request') as request:
        request.return_value.status_code = 200
        request.return_value.json.return_value = {'ok': True}
        assert client.post(f'{URL}/tune/cancel/').status_code == 200
    assert request.call_args.args[1].endswith('/tune/cancel')

from unittest.mock import patch

import pytest
from api.models import Device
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


def test_no_controls(client, nano):
    Device.objects.filter(pk=nano.pk).update(protocol=MUJINA)
    assert not any(client.get(f'{URL}/capabilities/').data['capabilities'].values())
    with patch('requests.post') as post, patch('requests.request') as request:
        assert client.post(f'{URL}/control/', {'action': 'reboot'}, format='json').status_code == 400
        assert client.post(f'{URL}/tune/', {'goal': 'efficiency'}, format='json').status_code == 400
    post.assert_not_called()
    request.assert_not_called()


def test_a_running_tune_can_still_be_cancelled(client, nano):
    Device.objects.filter(pk=nano.pk).update(protocol=MUJINA)
    with patch('requests.request') as request:
        request.return_value.status_code = 200
        request.return_value.json.return_value = {'ok': True}
        assert client.post(f'{URL}/tune/cancel/').status_code == 200
    assert request.call_args.args[1].endswith('/tune/cancel')

from unittest.mock import MagicMock, patch

import pytest
import requests
from django.contrib.auth.models import User
from rest_framework.test import APIClient

URL = '/api/devices/test-connection/'


@pytest.fixture
def auth_client(db):
    client = APIClient()
    client.force_authenticate(user=User.objects.create_superuser(username='conn', password='testpass123'))
    return client


def test_requires_login(db):
    with patch('requests.request') as request:
        response = APIClient().post(URL, {'make': 'bitaxe', 'ip_address': '192.168.1.50'}, format='json')
    assert response.status_code in (401, 403)
    request.assert_not_called()


def test_proxies_only_the_probe_fields(auth_client):
    upstream = MagicMock(status_code=200)
    upstream.json.return_value = {'ok': True, 'model': 'BM1370'}
    with patch('requests.request', return_value=upstream) as request:
        response = auth_client.post(
            URL, {'make': 'bitaxe', 'ip_address': '192.168.1.50', 'extra': 1}, format='json',
        )
    assert response.status_code == 200
    assert response.json() == {'ok': True, 'model': 'BM1370'}
    method, url = request.call_args.args
    assert (method, url.rsplit('/', 1)[-1]) == ('POST', 'test-connection')
    assert request.call_args.kwargs['json'] == {'make': 'bitaxe', 'ip_address': '192.168.1.50', 'port': None, 'protocol': None}


def test_data_service_down(auth_client):
    with patch('requests.request', side_effect=requests.exceptions.ConnectionError('boom')):
        response = auth_client.post(URL, {'make': 'bitaxe', 'ip_address': '192.168.1.50'}, format='json')
    assert response.status_code == 503
    assert response.json() == {'error': 'Data collector service unavailable'}


def test_saving_an_unreachable_device_still_works_for_api_users(auth_client):
    response = auth_client.post(
        '/api/devices/',
        {'device_id': 'quiet', 'device_name': 'Quiet', 'make': 'bitaxe', 'ip_address': '10.255.255.1'},
        format='json',
    )
    assert response.status_code == 201

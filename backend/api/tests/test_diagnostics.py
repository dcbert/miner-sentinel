from unittest.mock import Mock, patch

import pytest
from api.models import Device
from rest_framework.test import APIClient

URL = '/api/devices/avalon/diag-1/diagnostics/'


@pytest.fixture
def device(db):
    return Device.objects.create(
        device_id='diag-1', name='Diag', make='avalon', protocol='cgminer_tcp', ip_address='192.0.2.10',
    )


@pytest.fixture
def client(django_user_model):
    api = APIClient()
    api.force_authenticate(django_user_model.objects.create_user(username='u', password='p'))
    return api


@pytest.mark.django_db
def test_requires_login(device):
    with patch('requests.request') as proxied:
        assert APIClient().get(URL).status_code in (401, 403)
    proxied.assert_not_called()


@pytest.mark.django_db
def test_unknown_device_is_not_proxied(client):
    with patch('requests.request') as proxied:
        assert client.get(URL).status_code == 404
    proxied.assert_not_called()


@pytest.mark.django_db
def test_proxies_the_data_service(client, device):
    reply = Mock(status_code=200)
    reply.json.return_value = {'ok': True, 'text': 'report'}
    with patch('requests.request', return_value=reply) as proxied:
        response = client.get(URL)
    assert response.data == {'ok': True, 'text': 'report'}
    method, url = proxied.call_args.args
    assert (method, url.endswith('/diagnostics')) == ('GET', True)
    assert proxied.call_args.kwargs['params'] == {'make': 'avalon', 'device_id': 'diag-1', 'app_version': ''}

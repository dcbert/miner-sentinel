from unittest.mock import patch

import pytest
import requests
from api import first_poll
from django.contrib.auth.models import User
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


class InlineThread:
    def __init__(self, target, daemon=None):
        self.target = target

    def start(self):
        self.target()


@pytest.fixture
def client():
    api = APIClient()
    api.force_authenticate(User.objects.create_superuser('tester', password='x'))
    return api


@pytest.fixture
def inline():
    with patch.object(first_poll.threading, 'Thread', InlineThread):
        yield


def add(client, **extra):
    body = {'device_id': 'a', 'device_name': 'A', 'make': 'bitaxe', 'ip_address': '192.168.0.10', **extra}
    return client.post('/api/devices/', body, format='json')


def test_new_device_triggers_a_poll(client, inline, django_capture_on_commit_callbacks):
    with patch.object(first_poll.requests, 'post') as post:
        with django_capture_on_commit_callbacks(execute=True):
            assert add(client).status_code == 201
    post.assert_called_once()
    assert post.call_args[0][0].endswith('/poll')


def test_disabled_device_does_not_trigger_a_poll(client, inline, django_capture_on_commit_callbacks):
    with patch.object(first_poll.requests, 'post') as post:
        with django_capture_on_commit_callbacks(execute=True):
            assert add(client, is_active=False).status_code == 201
    post.assert_not_called()


def test_device_is_saved_when_the_collector_is_down(client, inline, django_capture_on_commit_callbacks):
    with patch.object(first_poll.requests, 'post', side_effect=requests.exceptions.ConnectionError):
        with django_capture_on_commit_callbacks(execute=True):
            assert add(client).status_code == 201

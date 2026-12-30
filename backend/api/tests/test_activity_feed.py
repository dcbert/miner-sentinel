from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import AlertEvent


@pytest.fixture
def auth_client(db):
    client = APIClient()
    client.force_authenticate(user=User.objects.create_user(username='feed-user', password='p'))
    return client


def _event(event_type, age_hours=0, severity=AlertEvent.SEVERITY_INFO):
    return AlertEvent.objects.create(
        event_type=event_type,
        severity=severity,
        message=event_type,
        created_at=timezone.now() - timedelta(hours=age_hours),
    )


def _types(client, **params):
    resp = client.get('/api/activity/', params)
    assert resp.status_code == 200
    return {r['event_type'] for r in resp.data['results']}


@pytest.mark.django_db
def test_highlights_are_records_blocks_and_recoveries_only(auth_client):
    for event_type in ('best_difficulty', 'near_miss', 'device_online', 'block_found',
                       'user_reboot', 'fan_changed', 'tune_finished', 'user_added'):
        _event(event_type)

    assert _types(auth_client, kind='highlight') == {
        'best_difficulty', 'near_miss', 'device_online', 'block_found',
    }
    assert {'user_reboot', 'fan_changed', 'tune_finished'} <= _types(auth_client, kind='all')


@pytest.mark.django_db
def test_since_and_until_bound_the_list(auth_client):
    _event('device_offline', age_hours=1)
    _event('pool_down', age_hours=30)
    _event('fan_dead', age_hours=60)
    now = timezone.now()

    assert _types(
        auth_client,
        since=(now - timedelta(hours=48)).isoformat(),
        until=(now - timedelta(hours=2)).isoformat(),
    ) == {'pool_down'}

"""since and until limit every kind of the Activity journal."""
from datetime import timedelta

import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import AlertEvent


@pytest.fixture
def client(db):
    user = User.objects.create_user(username='u', password='p')
    api = APIClient()
    api.force_authenticate(user=user)
    return api


def _events():
    now = timezone.now()
    for days in (10, 5, 1):
        AlertEvent.objects.create(
            event_type='pool_down', severity='critical', message=f'problem {days}',
            created_at=now - timedelta(days=days),
        )
        AlertEvent.objects.create(
            event_type='best_difficulty', severity='info', message=f'highlight {days}',
            created_at=now - timedelta(days=days),
        )
    return now


def _iso(at):
    return at.strftime('%Y-%m-%dT%H:%M:%SZ')


@pytest.mark.django_db
@pytest.mark.parametrize('params, expected', [
    ({'kind': 'all'}, ['highlight 5', 'problem 5']),
    ({'kind': 'problem'}, ['problem 5']),
    ({'kind': 'highlight'}, ['highlight 5']),
    ({'open': 'true'}, ['problem 5']),
])
def test_time_range_applies_to_every_kind(client, params, expected):
    now = _events()
    data = client.get('/api/activity/', {
        **params, 'since': _iso(now - timedelta(days=7)), 'until': _iso(now - timedelta(days=3)),
    }).data
    assert sorted(e['message'] for e in data['results']) == expected


@pytest.mark.django_db
def test_range_does_not_change_the_open_counts(client):
    now = _events()
    data = client.get('/api/activity/', {'until': _iso(now - timedelta(days=30))}).data
    assert data['results'] == []
    assert data['open_count'] == 3


@pytest.mark.django_db
@pytest.mark.parametrize('value', ['nonsense', '2026-13-45T00:00:00Z'])
def test_invalid_bound_is_ignored(client, value):
    _events()
    response = client.get('/api/activity/', {'since': value, 'until': value})
    assert response.status_code == 200
    assert len(response.data['results']) == 6

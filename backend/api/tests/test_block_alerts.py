import pytest
from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework.test import APIClient

from api.models import AlertEvent, merge_notification_rules


def test_block_rules_defaults_and_clamp():
    rules = merge_notification_rules({'near_miss': {'enabled': True, 'percent': 0}})
    assert rules['block_found']['enabled'] is True
    assert rules['block_found']['severity'] == 'critical'
    assert rules['near_miss'] == {**rules['near_miss'], 'enabled': True, 'percent': 0.1}
    assert merge_notification_rules({})['near_miss']['enabled'] is False


@pytest.mark.django_db
def test_block_stays_open_and_near_miss_does_not():
    client = APIClient()
    client.force_authenticate(user=User.objects.create_user(username='u', password='p'))
    block = AlertEvent.objects.create(event_type='block_found', severity='critical', message='b')
    miss = AlertEvent.objects.create(event_type='near_miss', severity='info', message='n')
    response = client.get(reverse('activity-list'), {'open': 'true', 'kind': 'all'})
    assert [e['id'] for e in response.data['results']] == [block.id]
    miss.refresh_from_db()
    assert miss.acknowledged_at is not None

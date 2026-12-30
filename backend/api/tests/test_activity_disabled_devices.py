"""Alerts of disabled devices stay in the history but no longer count as open."""
import pytest
from django.contrib.auth.models import User
from rest_framework.test import APIClient

from api.models import AlertEvent, Device


@pytest.mark.django_db
def test_disabled_device_alerts_are_not_open():
    client = APIClient()
    client.force_authenticate(user=User.objects.create_user(username='disabled-user', password='p'))
    device = Device.objects.create(
        device_id='bx-off',
        name='Spare',
        make=Device.MAKE_BITAXE,
        protocol=Device.PROTOCOL_HTTP_AXEOS,
        ip_address='192.168.1.8',
        is_active=False,
    )
    AlertEvent.objects.create(
        event_type='device_offline',
        severity=AlertEvent.SEVERITY_CRITICAL,
        device=device,
        message='Spare went offline',
    )
    fleet = AlertEvent.objects.create(
        event_type='pool_down', severity=AlertEvent.SEVERITY_WARN, message='Pool down',
    )

    resp = client.get('/api/activity/', {'open': 'true', 'kind': 'problem'})

    assert [r['id'] for r in resp.data['results']] == [fleet.id]
    assert resp.data['open_count'] == 1
    assert resp.data['critical_open_count'] == 0
    assert len(client.get('/api/activity/', {'kind': 'all'}).data['results']) == 2

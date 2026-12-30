from datetime import datetime, timedelta, timezone

import pytest
from django.contrib.auth.models import User
from rest_framework.test import APIClient

from api.models import CollectorSettings, Device, DeviceMiningStats, PoolStats
from api.uptime import count_slots, fleet_uptime, slot_seconds_for

NOW = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)


class TestCountSlots:
    def test_slot_size_follows_long_intervals(self):
        assert slot_seconds_for(2) == 600
        assert slot_seconds_for(15) == 1800

    def test_gap_counts_as_missed_without_another_source(self):
        result = count_slots(0, 1000, 100, {0, 1, 2, 3, 4}, {0, 1, 2, 3, 4}, None)
        assert result['uptime_percent'] == 50.0

    def test_silent_slots_are_left_out_after_the_other_source_starts(self):
        # slots 5 and 6: nothing answered at all; 7-9: only the other source did
        result = count_slots(0, 1000, 100, {0, 1, 2, 3, 4}, {0, 1, 2, 3, 4, 7, 8, 9}, 0)
        assert result == {
            'uptime_percent': 62.5, 'answered_slots': 5, 'expected_slots': 8, 'excluded_slots': 2,
        }

    def test_no_slot_is_unknown(self):
        assert count_slots(50, 150, 100, set(), set(), None)['uptime_percent'] is None

    def test_one_miss_never_shows_100(self):
        answered = set(range(4319))
        assert count_slots(0, 432000, 100, answered, answered, None)['uptime_percent'] == 99.9


def _device(name, created_hours_ago=1000, **kwargs):
    return Device.objects.create(
        device_id=name, name=name, make='bitaxe', ip_address='10.0.0.1',
        created_at=NOW - timedelta(hours=created_hours_ago), **kwargs,
    )


def _samples(device, from_hours_ago, to_hours_ago=0):
    at = NOW - timedelta(hours=from_hours_ago)
    rows = []
    while at < NOW - timedelta(hours=to_hours_ago):
        rows.append(DeviceMiningStats(device=device, recorded_at=at, hashrate_ghs=1))
        at += timedelta(minutes=5)
    DeviceMiningStats.objects.bulk_create(rows)


def _windows(name):
    return next(d for d in fleet_uptime(now=NOW)['devices'] if d['device_id'] == name)['windows']


@pytest.mark.django_db
class TestFleetUptime:
    def test_starts_at_first_sample(self):
        _samples(_device('a'), 12)
        assert _windows('a')['30d']['uptime_percent'] == 100.0
        assert _windows('a')['30d']['expected_slots'] == 12 * 6

    def test_starts_at_creation_when_later(self):
        _samples(_device('a', created_hours_ago=6), 12)
        assert _windows('a')['24h']['expected_slots'] == 6 * 6

    def test_never_answered_is_unknown(self):
        _device('a')
        assert _windows('a')['24h']['uptime_percent'] is None

    def test_disabled_is_unknown(self):
        _samples(_device('a', is_active=False), 12)
        assert _windows('a')['24h']['uptime_percent'] is None

    def test_single_miner_outage_counts(self):
        a = _device('a')
        _samples(a, 24, 12)
        assert _windows('a')['24h']['uptime_percent'] == 50.0

    def test_outage_counts_while_another_miner_answers(self):
        _samples(_device('a'), 24, 12)
        _samples(_device('b'), 24)
        assert _windows('a')['24h']['uptime_percent'] == 50.0

    def test_collector_downtime_is_left_out(self):
        for name in ('a', 'b'):
            device = _device(name)
            _samples(device, 24, 18)
            _samples(device, 6)
        window = _windows('a')['24h']
        assert window['uptime_percent'] == 100.0
        assert window['excluded_slots'] == 12 * 6

    def test_pool_data_shows_the_collector_was_running(self):
        _samples(_device('a'), 24, 12)
        PoolStats.objects.bulk_create([
            PoolStats(pool_type='ckpool', pool_address='x', recorded_at=NOW - timedelta(minutes=5 * i))
            for i in range(1, 289)
        ])
        assert _windows('a')['24h']['uptime_percent'] == 50.0

    def test_retention_limits_the_window(self):
        settings = CollectorSettings.get_settings()
        settings.metrics_retention_days = 1
        settings.save()
        _samples(_device('a'), 24)
        assert _windows('a')['30d']['expected_slots'] == 24 * 6


@pytest.mark.django_db
def test_endpoint_needs_login_and_filters():
    _device('a')
    _device('b')
    client = APIClient()
    assert client.get('/api/uptime/').status_code in (401, 403)
    client.force_authenticate(user=User.objects.create_superuser(username='u', password='p'))
    response = client.get('/api/uptime/', {'make': 'bitaxe', 'device_id': 'b'})
    assert response.status_code == 200
    assert [d['device_id'] for d in response.data['devices']] == ['b']
    assert set(response.data['devices'][0]['windows']) == {'24h', '7d', '30d'}


@pytest.mark.django_db
def test_saving_settings_keeps_the_last_summary_time():
    settings = CollectorSettings.get_settings()
    settings.notification_rules = {'weekly_summary': {'enabled': True, 'last_sent_at': '2026-03-01T00:00:00+00:00'}}
    settings.save()
    client = APIClient()
    client.force_authenticate(user=User.objects.create_superuser(username='u', password='p'))

    response = client.post(
        '/api/settings/collector/',
        {'notification_rules': {'weekly_summary': {'enabled': False, 'last_sent_at': ''}}},
        format='json',
    )

    assert response.status_code == 200
    stored = CollectorSettings.get_settings().notification_rules['weekly_summary']
    assert stored['enabled'] is False
    assert stored['last_sent_at'] == '2026-03-01T00:00:00+00:00'
    assert CollectorSettings.get_settings().get_notification_rules()['weekly_summary'].get('last_sent_at') is None

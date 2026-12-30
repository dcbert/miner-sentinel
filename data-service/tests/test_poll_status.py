"""Collector status follows what the devices answered, and polls never overlap."""
import sys
import threading
from pathlib import Path
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import app as data_app
from polling import PollRunner, poll_outcome, status_label


@pytest.mark.parametrize('total,answered,errors,expected', [
    (2, 2, [], 'success'),
    (2, 1, [], 'partial'),
    (2, 0, [], 'failed'),
    (2, 2, ['pool: down'], 'partial'),
    (0, 0, [], 'no_devices'),
    (0, 0, ['pool: down'], 'failed'),
    (None, None, [], 'success'),
    (None, None, ['pool: down'], 'failed'),
])
def test_poll_outcome(total, answered, errors, expected):
    assert poll_outcome(total, answered, errors) == expected


@pytest.mark.parametrize('cycle_ok,total,answered,expected', [
    (None, None, None, 'starting'),
    (True, 2, 2, 'healthy'),
    (True, 2, 1, 'healthy'),
    (True, 2, 0, 'unhealthy'),
    (False, 2, 0, 'unhealthy'),
    (False, 2, 2, 'degraded'),
    (True, 0, 0, 'no_devices'),
    (False, 0, 0, 'degraded'),
])
def test_status_label(cycle_ok, total, answered, expected):
    assert status_label(cycle_ok, total, answered) == expected


def _blocking_runner():
    release, entered = threading.Event(), threading.Semaphore(0)
    active, peak, runs = [0], [0], []

    def poll():
        active[0] += 1
        peak[0] = max(peak[0], active[0])
        entered.release()
        release.wait(5)
        active[0] -= 1
        runs.append(1)
        return {'outcome': 'success'}

    return PollRunner(poll), release, entered, peak, runs


def test_runner_never_overlaps_and_queues_one_follow_up():
    runner, release, entered, peak, runs = _blocking_runner()

    assert runner.request() == (1, False)
    assert entered.acquire(timeout=5)
    assert runner.run_scheduled() is False
    assert runner.request() == (2, True)
    assert runner.request() == (2, True)
    assert runner.snapshot() == (True, None)

    release.set()
    runner.join(5)

    running, last = runner.snapshot()
    assert (running, last['id']) == (False, 2)
    assert (len(runs), peak[0]) == (2, 1)


def test_runner_reports_a_crashed_poll_and_stays_usable():
    def poll():
        raise RuntimeError('boom')

    runner = PollRunner(poll)
    assert runner.run_scheduled() is True
    running, last = runner.snapshot()
    assert running is False
    assert (last['outcome'], last['error']) == ('failed', 'boom')
    assert runner.run_scheduled() is True


def test_poll_endpoint_returns_before_the_poll_ends():
    runner, release, entered, _, runs = _blocking_runner()
    with patch.object(data_app, 'poll_runner', runner):
        client = data_app.app.test_client()
        response = client.post('/poll')
        assert response.status_code == 202
        assert response.get_json()['poll_id'] == 1
        assert entered.acquire(timeout=5)
        assert runs == []
        release.set()
        runner.join(5)


def _cycle(total, answered):
    collectors = ('bitaxe_collector', 'avalon_collector', 'nmaxe_collector', 'nerdnos_collector')
    patches = [patch.object(getattr(data_app, name), 'collect_all_devices') for name in collectors]
    patches += [
        patch.object(data_app, 'load_settings_from_database'),
        patch.object(data_app, 'load_active_devices'),
        patch.object(data_app, 'database_now', return_value=None),
        patch.object(data_app, 'count_answered', return_value=(total, answered)),
        patch.object(data_app, 'resolve_open_alerts'),
        patch.object(data_app, 'collection_health', dict.fromkeys(data_app.collection_health)),
        patch.object(data_app, 'collector_settings', {'ckpool_address': ''}),
    ]
    for p in patches:
        p.start()
    try:
        result = data_app.poll_all_sources()
        client = data_app.app.test_client()
        with patch('psycopg2.connect', side_effect=Exception('no db')):
            return result, client.get('/status').get_json(), client.get('/health').status_code
    finally:
        for p in reversed(patches):
            p.stop()


def test_status_is_unhealthy_but_health_stays_ok_when_no_device_answers():
    result, body, health = _cycle(2, 0)
    assert result['outcome'] == 'failed'
    assert body['status'] == 'unhealthy'
    assert (body['devices_answered'], body['devices_total']) == (0, 2)
    assert body['last_success_at'] is None
    assert health == 200


def test_status_counts_answered_devices():
    result, body, _ = _cycle(3, 2)
    assert result['outcome'] == 'partial'
    assert body['status'] == 'healthy'
    assert (body['devices_answered'], body['devices_total']) == (2, 3)
    assert body['last_success_at'] is not None

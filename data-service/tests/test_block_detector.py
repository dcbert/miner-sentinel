from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest

from collectors.normalized import parse_difficulty
from notifications import block_detector as bd
from notifications.emitter import is_highlight_event
from notifications.rules import NotificationRules

DIFF = 100e12


def reading(**kw):
    base = {
        'make': 'bitaxe', 'device_id': 'd1', 'name': 'Miner', 'ip_address': '10.0.0.2',
        'mac_address': 'aa', 'uptime_seconds': 100, 'blocks_found': 0,
        'best_difficulty': 1e9, 'best_session_difficulty': 1e9, 'details': {},
    }
    base.update(kw)
    return base


def run(tracker, *readings, percent=None, difficulty=DIFF):
    return [tracker.observe(r, lambda: difficulty, percent) for r in readings]


def keys(findings):
    return [f.event_key if f else None for f in findings]


def test_share_reaching_difficulty_alerts_once():
    high = reading(best_difficulty=DIFF, uptime_seconds=200)
    assert keys(run(bd.BlockTracker(), reading(), high, high)) == [None, 'block_found', None]


def test_first_reading_and_restart_never_alert():
    first = reading(best_difficulty=2 * DIFF, best_session_difficulty=2 * DIFF, blocks_found=3)
    assert keys(run(bd.BlockTracker(), first, first)) == [None, None]


def test_replaced_hardware_is_a_new_device():
    other = reading(mac_address='bb', best_difficulty=2 * DIFF, blocks_found=2)
    assert keys(run(bd.BlockTracker(), reading(), other)) == [None, None]


def test_block_counter_increase_needs_no_difficulty():
    found = reading(blocks_found=1, uptime_seconds=200)
    assert keys(run(bd.BlockTracker(), reading(), found, difficulty=None)) == [None, 'block_found']


def test_counter_reset_does_not_alert_and_a_later_block_does():
    t = bd.BlockTracker()
    assert keys(run(
        t,
        reading(blocks_found=2, uptime_seconds=5000),
        reading(blocks_found=0, uptime_seconds=60),
        reading(blocks_found=1, uptime_seconds=120),
    )) == [None, None, 'block_found']


def test_value_that_comes_back_after_a_reboot_does_not_alert():
    old = reading(best_difficulty=2 * DIFF, blocks_found=1, uptime_seconds=5000)
    gone = reading(best_difficulty=0, best_session_difficulty=0, blocks_found=1, uptime_seconds=60)
    back = reading(best_difficulty=2 * DIFF, blocks_found=1, uptime_seconds=120)
    assert keys(run(bd.BlockTracker(), old, gone, back)) == [None, None, None]


def test_empty_reply_is_not_a_zero_baseline():
    empty = reading(uptime_seconds=0, blocks_found=0, best_difficulty=None,
                    best_session_difficulty=None)
    full = reading(blocks_found=1)
    assert keys(run(bd.BlockTracker(), empty, full)) == [None, None]
    assert keys(run(bd.BlockTracker(), full, empty, full)) == [None, None, None]


def test_avalon_best_share_restarts_with_the_miner():
    t = bd.BlockTracker()
    kw = {'make': 'avalon', 'best_session_difficulty': None}
    assert keys(run(
        t,
        reading(best_difficulty=2 * DIFF, uptime_seconds=5000, **kw),
        reading(best_difficulty=1e6, uptime_seconds=60, **kw),
        reading(best_difficulty=DIFF, uptime_seconds=120, **kw),
    )) == [None, None, 'block_found']


def test_unknown_difficulty_does_nothing():
    high = reading(best_difficulty=DIFF)
    assert keys(run(bd.BlockTracker(), reading(), high, difficulty=None)) == [None, None]


def test_near_miss_only_when_chosen():
    near = reading(best_difficulty=0.2 * DIFF)
    assert keys(run(bd.BlockTracker(), reading(), near)) == [None, None]
    assert keys(run(bd.BlockTracker(), reading(), near, percent=10)) == [None, 'near_miss']


@pytest.mark.parametrize('value,expected', [
    ('132.5T', 132.5e12), (1.2e14, 1.2e14), ('1.2 P', 1.2e15),
    ('132.5X', None), ('1.2', None), (0, None), (None, None), ('', None),
])
def test_network_difficulty_is_parsed_strictly(value, expected):
    assert bd.network_difficulty_value(value) == expected


def test_share_strings_above_tera_keep_their_unit():
    assert parse_difficulty('1.5 P') == 1.5e15


class TestSources:
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)

    @pytest.fixture(autouse=True)
    def clean(self, monkeypatch):
        monkeypatch.setattr(bd, '_fetched', (None, None))

    def _db(self, updated_at):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = (DIFF, updated_at)
        return patch.object(bd.psycopg2, 'connect', return_value=conn)

    def test_stale_cache_is_ignored(self):
        with self._db(self.now - timedelta(hours=25)):
            assert bd.cached_difficulty('url', self.now) is None
        with self._db(self.now - timedelta(hours=1)):
            assert bd.cached_difficulty('url', self.now) == DIFF

    def test_failed_fetch_keeps_a_recent_value_only(self):
        response = MagicMock()
        response.json.return_value = {'currentDifficulty': DIFF}
        with patch.object(bd.requests, 'get', return_value=response):
            assert bd.fetched_difficulty(self.now) == DIFF
        with patch.object(bd.requests, 'get', side_effect=OSError):
            assert bd.fetched_difficulty(self.now + timedelta(hours=2)) == DIFF
            assert bd.fetched_difficulty(self.now + timedelta(hours=25)) is None


class TestCheck:
    def _check(self, readings, rules=None):
        telegram = MagicMock()
        with patch.object(bd, 'tracker', bd.BlockTracker()), \
                patch.object(bd, 'emit_alert') as emit, \
                patch.object(bd, 'resolve_open_alerts') as resolve:
            for r in readings:
                with patch.object(bd, '_latest_readings', return_value=[r]):
                    bd.check_block_events(
                        database_url='url', since=datetime.now(timezone.utc),
                        telegram=telegram, discord=None,
                        rules=NotificationRules(rules),
                    )
        return emit, resolve

    def test_emits_with_the_difficulty_the_miner_reports(self):
        details = {'network_diff': '100T'}
        emit, resolve = self._check([
            reading(details=details), reading(best_difficulty=DIFF, details=details),
        ])
        kwargs = emit.call_args.kwargs
        assert kwargs['event_key'] == 'block_found'
        assert kwargs['method_name'] == 'send_block_found_alert'
        assert 'possible block found' in kwargs['message']
        resolve.assert_called_once_with('url', 'block_found', 'bitaxe', 'd1')

    def test_disabled_rule_emits_nothing(self):
        emit, _ = self._check(
            [reading(), reading(blocks_found=1)],
            rules={'block_found': {'enabled': False}},
        )
        emit.assert_not_called()

    def test_block_is_an_open_alert_and_near_miss_is_news(self):
        assert not is_highlight_event('block_found', 'critical')
        assert is_highlight_event('near_miss', 'info')

    def test_rule_defaults(self):
        rules = NotificationRules()
        assert rules.enabled('block_found')
        assert not rules.enabled('near_miss')
        assert NotificationRules({'near_miss': {'percent': 500}}).get('near_miss', 'percent') == 99.0

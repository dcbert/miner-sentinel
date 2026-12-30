"""Regressions found in review. Only fakes and throwaway local servers: no miner, no database."""

import threading
import time
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import psycopg2
import pytest
from redaction import Redactor
from test_tuner import FAST, LIMITS, FakeAvalon, FakeAxe, FakeStore, make_tuner

import diagnostics
from control import connection_test, discovery
from control.tune_service import Busy, TuneManager
from control.tuner import AvalonDriver, BitaxeDriver, Tuner, default_timing, save_until_stored
from notifications import block_detector as bd
from notifications import weekly_summary as ws
from notifications.rules import NotificationRules

DEVICE = {'make': 'bitaxe', 'device_id': 'x', 'ip_address': '10.0.0.1', 'port': 80, 'is_active': True, 'name': 'x'}


def manager(dev, store=None):
    store = store or FakeStore()
    return TuneManager(store, driver_factory=lambda *a: BitaxeDriver(dev), sleep=lambda s: None), store


def stored_run(store, status='failed', restored=False, original=(525.0, 1100), steps=((690, 1250),)):
    rid = store.create(make='bitaxe', device_id='x', goal='hashrate', limits=LIMITS, timing=FAST)
    store.runs[rid].update(
        status=status, restored=restored, original={'frequency': original[0], 'voltage': original[1]},
        steps=[{'frequency': f, 'voltage': v} for f, v in steps],
    )
    return rid


def run_hot_and_abort(mgr, store):
    out = mgr.start(DEVICE, 'hashrate', {'max_temp_c': 30}, FAST)
    mgr.join('bitaxe', 'x', 10)
    return store.runs[out['run_id']]


# 1. the user's own settings win over an old unrestored original

def test_settings_made_outside_a_run_are_the_original():
    dev = FakeAxe(freq=400, volt=1000, temp_per_mhz=0.01)
    mgr, store = manager(dev)
    stored_run(store, original=(690.0, 1250), steps=())
    assert run_hot_and_abort(mgr, store)['original'] == {'frequency': 400.0, 'voltage': 1000}
    assert (dev.freq, dev.volt) == (400.0, 1000.0)


@pytest.mark.parametrize('action', ['frequency', 'voltage', 'workmode'])
def test_a_manual_change_ends_the_unrestored_state_even_after_a_service_restart(action):
    dev = FakeAxe(freq=690, volt=1250, temp_per_mhz=0.01)
    mgr, store = manager(dev)
    old = stored_run(store)
    mgr.manual_change('bitaxe', 'x', action)
    assert store.runs[old]['restored'] is None
    restarted, _ = manager(dev, store)
    assert run_hot_and_abort(restarted, store)['original'] == {'frequency': 690.0, 'voltage': 1250}


def test_a_tuned_setting_left_behind_twice_keeps_the_first_original():
    dev = FakeAxe(freq=690, volt=1250, temp_per_mhz=0.01)
    mgr, store = manager(dev)
    stored_run(store)
    dev.fail_apply = True
    with patch('control.tuner.RESTORE_WAIT_S', 0):
        second = run_hot_and_abort(mgr, store)
    assert second['restored'] is False
    dev.fail_apply = False
    third = run_hot_and_abort(mgr, store)
    assert third['original'] == {'frequency': 525.0, 'voltage': 1100}


def test_control_endpoint_records_a_manual_change(monkeypatch):
    import app as service

    mgr, store = manager(FakeAxe())
    old = stored_run(store)
    monkeypatch.setattr(service, 'tune_manager', mgr)
    monkeypatch.setattr(service, '_lookup_device', lambda *a: dict(DEVICE))
    monkeypatch.setattr(service, 'execute_control', MagicMock(return_value={}))
    body = {'make': 'bitaxe', 'device_id': 'x', 'action': 'frequency'}
    assert service.app.test_client().post('/control', json=body).status_code == 200
    assert store.runs[old]['restored'] is None


# 2. recovery survives database errors and never locks a miner

class Blip(FakeStore):
    def __init__(self, failures, error=psycopg2.OperationalError):
        super().__init__()
        self.failures, self.error = failures, error

    def update(self, *a, **k):
        if self.failures:
            self.failures -= 1
            raise self.error('database is down')
        super().update(*a, **k)


@pytest.mark.parametrize('failures', [1, 2, 5])
def test_recovery_restores_and_saves_despite_database_errors(failures):
    dev = FakeAxe(freq=690, volt=1250)
    mgr, store = manager(dev, Blip(failures))
    rid = stored_run(store, status='running', restored=None)
    mgr.recover(attempts=1, wait_s=0)
    assert (dev.freq, dev.volt) == (525.0, 1100.0)
    assert store.runs[rid]['status'] == 'interrupted'
    assert mgr.refusal('bitaxe', 'x', 'frequency') is None


def test_one_broken_run_does_not_stop_the_others():
    dev = FakeAxe(freq=690, volt=1250)
    mgr, store = manager(dev)
    broken = stored_run(store, status='running', restored=None)
    other = stored_run(store, status='running', restored=None)
    real = store.log_event

    def log(rid, *a):
        if rid == broken:
            raise KeyError('boom')
        real(rid, *a)
    store.log_event = log
    mgr.recover(attempts=1, wait_s=0)
    assert store.runs[other]['status'] == 'interrupted'


def test_a_row_nobody_works_on_locks_nothing():
    dev = FakeAxe(temp_per_mhz=0.01)
    mgr, store = manager(dev)
    mgr.recover(attempts=1, wait_s=0)
    stored_run(store, status='running', restored=None)
    assert mgr.refusal('bitaxe', 'x', 'frequency') is None
    assert mgr.status('bitaxe', 'x')['active'] is False
    mgr.start(DEVICE, 'hashrate', {'max_temp_c': 30}, FAST)
    mgr.join('bitaxe', 'x', 10)


def test_before_recovery_an_unfinished_row_still_blocks_a_new_run():
    mgr, store = manager(FakeAxe())
    stored_run(store, status='running', restored=None)
    with pytest.raises(Busy):
        mgr.start(DEVICE, 'hashrate', None, FAST)


# 3. heat left from the previous step

def avalon_run(start, max_temp=66):
    dev = FakeAvalon()
    dev.mode = dev.shown = start
    store = FakeStore()
    limits = {**LIMITS, 'max_temp_c': max_temp}
    rid = store.create(make='avalon', device_id='a', goal='hashrate', limits=limits, timing=default_timing())
    Tuner(driver=AvalonDriver(dev), store=store, run_id=rid, goal='hashrate', limits=limits,
          timing=default_timing(), cancel=threading.Event(), sleep=lambda s: None).run()
    return dev, store.runs[rid]


@pytest.mark.parametrize('start', [0, 1, 2])
def test_slow_avalon_read_back_does_not_abort_on_old_heat(start):
    dev, run = avalon_run(start)
    assert run['status'] == 'completed'
    assert dev.mode == 1


@pytest.mark.parametrize('temps,status', [
    ([90, 85, 80, 75], 'completed'), ([90, 90, 90, 90], 'aborted'), ([80, 85, 90, 95], 'aborted'),
])
def test_stepping_up_aborts_only_when_hot_and_not_falling(temps, status):
    dev = FakeAxe(temp_per_mhz=0.01, lag_until_restart=True)
    real, left = dev.get_info, list(temps)

    def info():
        data = real()
        if dev.pending and left:
            data['temp'] = left.pop(0)
        return data
    dev.get_info = info
    tuner, store, rid = make_tuner(dev)
    tuner.timing = {**FAST, 'apply_timeout_s': 3}
    tuner.run()
    assert store.runs[rid]['status'] == status


# 4. no power reading

def no_power(dev, reads=None):
    real, left = dev.get_info, [reads]

    def info():
        data = real()
        if left[0] is None:
            data['power'] = 0
        elif left[0] > 0:
            left[0] -= 1
            data['power'] = 0
        return data
    dev.get_info = info


def test_no_power_does_not_stop_a_run_without_a_user_limit():
    dev = FakeAxe(temp_per_mhz=0.01)
    no_power(dev)
    mgr, store = manager(dev)
    out = mgr.start(DEVICE, 'hashrate', None, FAST)
    mgr.join('bitaxe', 'x', 10)
    assert store.runs[out['run_id']]['status'] == 'completed'


def test_one_missing_power_reading_is_tolerated_with_a_user_limit():
    dev = FakeAxe(temp_per_mhz=0.01)
    tuner, store, rid = make_tuner(dev, limits={**LIMITS, 'max_power_w': 40})
    real, calls = tuner.driver.read_sample, {'n': 0}

    def sample():
        calls['n'] += 1
        data = real()
        return {**data, 'power_w': 0} if calls['n'] == 4 else data
    tuner.driver.read_sample = sample
    tuner.run()
    step = store.runs[rid]['steps'][0]
    assert step['status'] == 'ok'
    assert step['power_w'] > 10


# 5. redaction time and reply size

@pytest.mark.parametrize('text', [
    'a' * 32768, '1' * 32768, 'a.' * 16384, 'a-' * 16384, 'a@' * 16384, '@a.' * 10000, ']' + ' ' * 32768,
    'mac[' + '] ' * 16384, 'a ' * 16384, ' ' * 32768, '1.' * 16384, 'ab:' * 10000, '"a":' * 8000,
    ' '.join(f'user=w{i:05d}' for i in range(2900)),
], ids=lambda t: repr(t[:8]))
def test_redaction_of_a_full_reply_is_quick(text):
    started = time.perf_counter()
    redactor = Redactor()
    redactor.learn(text)
    redactor.redact(text)
    assert time.perf_counter() - started < 1.0


def test_long_email_addresses_are_still_removed():
    assert Redactor().redact('mail ' + 'a' * 100 + '@example.org now') == 'mail {redacted-email} now'


def streamed(chunks):
    reply = MagicMock(ok=True)
    reply.__enter__.return_value = reply
    reply.iter_content.return_value = chunks
    return reply


def test_http_reply_is_streamed_and_cut_at_32_kb():
    def endless():
        while True:
            yield b'x' * 1000
    with patch.object(diagnostics.requests, 'get', return_value=streamed(endless())) as get:
        [(_, body, _)] = diagnostics.read_miner(DEVICE)
    assert len(body) == 32 * 1024
    assert get.call_args.kwargs['stream'] is True
    assert get.call_args.kwargs['allow_redirects'] is False


def test_a_trickling_reply_is_cut_by_time(monkeypatch):
    monkeypatch.setattr(diagnostics, 'TIMEOUT_SECONDS', 0.05)

    def trickle():
        while True:
            time.sleep(0.01)
            yield b'x'
    with patch.object(diagnostics.requests, 'get', return_value=streamed(trickle())):
        [(_, body, _)] = diagnostics.read_miner(DEVICE)
    assert 0 < len(body) < 100


# 6. probe targets

@pytest.mark.parametrize('ip', ['127.0.0.1', '169.254.169.254', '0.0.0.0', '0.1.2.3', '224.0.0.1', '240.0.0.1',
                                '255.255.255.255'])
def test_special_addresses_are_refused_without_a_probe(ip):
    with patch.object(discovery.requests, 'get') as get:
        body, code = connection_test.check_connection({'make': 'bitaxe', 'ip_address': ip})
    assert (code, body['error']) == (400, 'The connection test only works with private (LAN) addresses.')
    get.assert_not_called()


@pytest.mark.parametrize('make', ['bitaxe', 'nerdnos'])
def test_redirects_are_not_followed(make):
    reply = MagicMock(status_code=302)
    reply.json.return_value = {'model': 'LEAK'}
    with patch.object(connection_test.requests, 'get', return_value=reply) as get:
        body, _ = connection_test.check_connection({'make': make, 'ip_address': '192.168.1.5'})
    assert body['ok'] is False
    assert all(c.kwargs['allow_redirects'] is False for c in get.call_args_list)


# 7 and 8. block alerts

def reading(**kw):
    return {
        'make': 'bitaxe', 'device_id': 'd1', 'name': 'Miner', 'ip_address': '10.0.0.2', 'mac_address': 'aa',
        'uptime_seconds': 100, 'blocks_found': 0, 'best_difficulty': 1e9, 'best_session_difficulty': 1e9,
        'details': {}, **kw,
    }


def test_share_record_waits_for_a_network_difficulty():
    tracker = bd.BlockTracker()
    tracker.observe(reading(), lambda: 1e14)
    high = reading(best_difficulty=2e14, uptime_seconds=200)
    assert tracker.observe(high, lambda: None) is None
    assert tracker.observe(high, lambda: 1e14).event_key == 'block_found'
    assert tracker.observe(high, lambda: 1e14) is None


@pytest.mark.parametrize('changes', [{'ip_address': '10.0.0.9'}, {'mac_address': None}, {'mac_address': 'AA'}])
def test_same_miner_is_recognised(changes):
    tracker = bd.BlockTracker()
    tracker.observe(reading(), lambda: 1e14)
    assert tracker.observe(reading(blocks_found=1, uptime_seconds=200, **changes), lambda: 1e14)


def check(readings, telegram, rules=None):
    with patch.object(bd, '_latest_readings', return_value=readings):
        bd.check_block_events(database_url='url', since=datetime.now(timezone.utc), telegram=telegram,
                              discord=None, rules=NotificationRules(rules))


@pytest.fixture
def block_run(monkeypatch):
    monkeypatch.setattr(bd, 'tracker', bd.BlockTracker())
    monkeypatch.setattr(bd, '_unsent', [])
    telegram = MagicMock()
    telegram.send_block_found_alert.return_value = False
    with patch.object(bd, 'resolve_open_alerts'), \
            patch('notifications.emitter.psycopg2.connect') as connect:
        connect.return_value.cursor.return_value.fetchone.side_effect = [(1,), None, (7,)]
        check([reading()], telegram)
        check([reading(blocks_found=1, uptime_seconds=200)], telegram)
        yield telegram, connect


def test_lost_block_message_is_sent_again_without_a_second_event(block_run):
    telegram, connect = block_run
    connections = connect.call_count
    check([], telegram)
    telegram.send_block_found_alert.return_value = True
    check([], telegram)
    check([], telegram)
    assert telegram.send_block_found_alert.call_count == 3
    assert connect.call_count == connections


def test_block_message_is_dropped_after_a_day(block_run, monkeypatch):
    telegram, _ = block_run
    monkeypatch.setattr(bd, 'RETRY_FOR', timedelta(0))
    check([], telegram)
    assert telegram.send_block_found_alert.call_count == 1


# 9. saving

@pytest.mark.parametrize('error,calls', [(psycopg2.OperationalError, 4), (ValueError, 2)])
def test_only_connection_errors_are_retried(error, calls):
    store = MagicMock()
    store.update.side_effect = [error('x')] * 3 + [None] if calls == 4 else error('x')
    save_until_stored(store, 1, lambda s: None, status='failed', steps=[1])
    assert store.update.call_count == calls
    if calls == 2:
        assert 'steps' not in store.update.call_args.kwargs


# 10. Discord limit

def test_weekly_summary_fits_a_discord_message():
    summary = {
        'devices': [('N' * 100, 99.9)] * 40, 'uptime_percent': 99.0, 'hashrate_ghs': 1e9, 'best_share': 1e18,
        'energy_kwh': 1e6, 'energy_cost': 1e6, 'currency': 'EUR', 'without_power': 40,
    }
    text = ws.format_summary(summary)
    assert len(text) < 1900
    assert text.count('\n- ') == 16
    assert text.endswith('- and 25 more')


# 11. automatic restart and revert

@pytest.mark.parametrize('module,name', [('bitaxe_collector', 'BitAxeCollector'), ('avalon_collector', 'AvalonCollector')])
@pytest.mark.parametrize('tuning', [True, False])
def test_stagnation_does_not_restart_a_miner_that_is_tuning(module, name, tuning):
    import importlib
    collector = getattr(importlib.import_module(f'collectors.{module}'), name)('postgresql://unused')
    collector.update_notification_rules({'auto_restart': {'enabled': True}})
    collector.tuning_active = lambda device_id: tuning
    conn = MagicMock()
    conn.cursor.return_value.fetchall.return_value = [(500.0,)] * 3
    with patch.object(collector, 'get_db_connection', return_value=conn), \
            patch.object(collector, 'restart_device') as restart, patch.object(collector, '_notify'):
        collector.check_hashrate_stagnation(1, 'x', 'x', 500.0, '10.0.0.1')
    assert restart.called is not tuning


def test_manual_changes_are_refused_while_a_revert_works():
    dev = FakeAxe(freq=690, volt=1250)
    mgr, store = manager(dev)
    stored_run(store, status='completed', restored=None)
    seen = []
    real = dev.set_frequency_voltage

    def apply(f, v):
        seen.append(mgr.refusal('bitaxe', 'x', 'frequency'))
        with pytest.raises(Busy):
            mgr.start(DEVICE, 'hashrate', None, FAST)
        real(f, v)
    dev.set_frequency_voltage = apply
    mgr.revert(DEVICE)
    assert seen and 'Cancel' not in seen[0]
    assert mgr.refusal('bitaxe', 'x', 'frequency') is None

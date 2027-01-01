"""Avalon Nano 3S with Mujina firmware. The fixtures follow the ixOS v6.0.0 source; they are not device captures."""

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import diagnostics
import pytest
import requests
from collectors.mujina_collector import PROTOCOL_MUJINA, MujinaCollector

from control import connection_test, discovery
from control.tune_service import TuneManager

FIXTURES = Path(__file__).parent / 'fixtures' / 'mujina'
IP = '192.168.1.11'
PATHS = {
    'api/v0/miner': 'nano3s_miner.json',
    'api/v0/pools': 'nano3s_pools.json',
    'api/v0/system': 'nano3s_system.json',
    'nano3s-detail': 'nano3s_detail.json',
}


HTML = json.JSONDecodeError('Expecting value', '<!DOCTYPE html>', 0)


def load(path):
    return json.loads((FIXTURES / PATHS[path]).read_text())


def web(replies):
    """requests.get for a miner; a path that is not in `replies` answers 404."""
    def get(url, **kwargs):
        path = url.split('/', 3)[3]
        reply = replies.get(path, 404)
        if isinstance(reply, int):
            return MagicMock(status_code=reply)
        response = MagicMock(status_code=200)
        if isinstance(reply, Exception):
            response.json.side_effect = reply
        else:
            response.json.return_value = reply
        return response
    return patch('requests.get', side_effect=get)


def nano(**changes):
    return {path: load(path) for path in PATHS} | changes


def snapshot(replies):
    collector = MujinaCollector('postgresql://u:p@localhost/db')
    with web(replies):
        raw = collector._read_miner(IP, 80)
    return collector.normalize_responses('nano', IP, 'Desk', *raw)


def test_values():
    snap = snapshot(nano())
    assert snap.make == 'avalon'
    assert snap.mining.hashrate_ghs == 5370
    assert snap.system.expected_hashrate_ghs == 5600
    assert (snap.mining.shares_accepted, snap.mining.shares_rejected) == (42, 2)
    assert snap.mining.uptime_seconds == 86400
    assert snap.mining.best_difficulty == 1234567
    assert (snap.mining.pool_url, snap.mining.pool_user) == ('stratum+tcp://pool.example:3333', 'bc1qexample.nano')
    assert (snap.hardware.temperature_c, snap.hardware.temperature_chip_c) == (61.0, 78.5)
    assert snap.hardware.power_watts == 105.5
    assert snap.hardware.efficiency_j_per_th == pytest.approx(19.65, abs=0.01)
    assert (snap.hardware.fan_speed_rpm, snap.hardware.fan_speed_percent) == (2310, 45)
    assert snap.hardware.voltage == 3.4
    assert snap.hardware.frequency_mhz == 350
    assert snap.system.firmware_version == 'ixOS v6.0.0'
    assert snap.system.model_reported == 'Avalon Nano 3S'


def test_starting_miner_has_no_hashrate_instead_of_a_calculated_one():
    snap = snapshot(nano(**{'nano3s-detail': 503}))
    assert snap.mining.hashrate_ghs == 0
    assert snap.hardware.frequency_mhz is None


def test_forks_without_pools_and_system():
    replies = nano()
    del replies['api/v0/pools'], replies['api/v0/system']
    snap = snapshot(replies)
    assert snap.mining.pool_url == 'stratum+tcp://pool.example:3333'
    assert snap.system.firmware_version is None
    assert snap.system.model_reported == 'Avalon Nano3s'


@pytest.mark.parametrize('failure', [500, HTML])
def test_failing_label_endpoints_do_not_hide_the_miner(failure):
    replies = nano(**{'api/v0/system': failure, 'api/v0/pools': failure})
    assert snapshot(replies).mining.hashrate_ghs == 5370
    with web(replies):
        assert discovery._probe_http(IP)['model'] == 'Avalon Nano3s'


def test_paused_miner_has_no_hashrate():
    snap = snapshot(nano(**{'nano3s-detail': load('nano3s-detail') | {'paused': True}}))
    assert snap.mining.hashrate_ghs == 0
    assert snap.system.details['control_state']['paused'] is True


def test_pause_flag_that_does_not_stop_the_chips_is_ignored():
    snap = snapshot(nano(**{'api/v0/miner': load('api/v0/miner') | {'paused': True}}))
    assert snap.mining.hashrate_ghs == 5370
    assert snap.system.details['control_state']['paused'] is False


@pytest.mark.parametrize('paused', [True, False])
def test_a_paused_miner_gives_no_stagnation_alert(paused):
    collector = MujinaCollector('postgresql://u:p@localhost/db')
    collector.writer = MagicMock()
    with web(nano(**{'nano3s-detail': load('nano3s-detail') | {'paused': paused}})), \
            patch.object(collector, 'get_db_connection') as db, \
            patch.object(collector, 'update_device_status'), \
            patch.object(collector, 'check_hashrate_stagnation') as stagnation, \
            patch.object(collector, 'check_best_difficulty_improvement'), \
            patch('collectors.avalon_collector.run_device_health_checks'):
        db.return_value.cursor.return_value.fetchone.return_value = (1, 'Desk')
        collector.collect_device_data('nano', IP)
    assert stagnation.called is not paused


def test_recovery_sends_nothing_to_a_miner_that_got_mujina():
    store, factory = MagicMock(), MagicMock()
    store.unfinished.return_value = [{
        'id': 1, 'device_make': 'avalon', 'device_key': 'nano', 'ip_address': IP, 'port': 80,
        'protocol': PROTOCOL_MUJINA, 'original': {'workmode': 1}, 'timing': None,
    }]
    TuneManager(store, driver_factory=factory, sleep=lambda s: None).recover()
    factory.assert_not_called()
    assert store.update.call_args.kwargs['status'] == 'interrupted'


def test_missing_sensors():
    miner = load('api/v0/miner')
    miner['boards'][0] |= {'fans': [], 'powers': [], 'temperatures': [{'name': 'outlet', 'temperature_c': None}]}
    snap = snapshot(nano(**{'api/v0/miner': miner}))
    assert snap.hardware.temperature_c is None
    assert snap.hardware.power_watts is None
    assert snap.hardware.fan_speed_rpm is None


def test_collection_stores_the_snapshot_and_never_restarts_the_miner():
    collector = MujinaCollector('postgresql://u:p@localhost/db')
    collector.update_devices([{'device_id': 'nano', 'device_name': 'Desk', 'ip_address': IP, 'port': None}])
    collector.writer = MagicMock()
    with web(nano()), patch.object(collector, 'get_db_connection') as db, \
            patch.object(collector, 'update_device_status') as status, \
            patch.object(collector, 'check_hashrate_stagnation'), \
            patch.object(collector, 'check_best_difficulty_improvement'), \
            patch('collectors.avalon_collector.run_device_health_checks'):
        db.return_value.cursor.return_value.fetchone.return_value = (1, 'Desk')
        collector.collect_all_devices()
    assert collector.writer.write_snapshot.call_args.args[0].mining.hashrate_ghs == 5370
    status.assert_called_once_with('nano', IP, True)
    with patch('socket.socket') as sock:
        assert collector.restart_device(IP, 'nano', 'Desk', port=80) is False
    sock.assert_not_called()


def refused():
    sock = MagicMock()
    sock.connect.side_effect = ConnectionRefusedError(111, 'Connection refused')
    return patch.object(discovery.socket, 'socket', return_value=sock)


def original():
    sock = MagicMock()
    sock.recv.side_effect = [b'{"VERSION":[{"PROD":"AvalonNano3s"}]}\x00', b'']
    return patch.object(discovery.socket, 'socket', return_value=sock)


@pytest.mark.parametrize('chosen', [None, 'cgminer_tcp', PROTOCOL_MUJINA])
def test_connection_test_finds_mujina_whatever_was_chosen(chosen):
    with web(nano()), refused():
        body, code = connection_test.check_connection({'make': 'avalon', 'ip_address': IP, 'protocol': chosen})
    assert (code, body['ok'], body['protocol'], body['port']) == (200, True, PROTOCOL_MUJINA, 80)
    assert (body['model'], body['firmware']) == ('Avalon Nano 3S', 'ixOS v6.0.0')


def test_connection_test_finds_the_original_firmware():
    # Its web page answers every path with HTML and status 200
    with web({path: HTML for path in PATHS}), original():
        body, _ = connection_test.check_connection(
            {'make': 'avalon', 'ip_address': IP, 'protocol': PROTOCOL_MUJINA, 'port': 80})
    assert (body['ok'], body['protocol'], body['port']) == (True, 'cgminer_tcp', 4028)


def test_connection_test_explains_other_mujina_hardware():
    miner = load('api/v0/miner')
    miner['boards'][0]['model'] = 'Bitaxe Gamma'
    with web({'api/v0/miner': miner}), refused():
        body, _ = connection_test.check_connection({'make': 'avalon', 'ip_address': IP})
    assert body['ok'] is False
    assert 'Bitaxe Gamma' in body['error']


AXEOS_LOOKALIKE = {'deviceModel': 'Avalon Nano 3S', 'ASICModel': 'A3197S', 'hostname': 'nano'}


def test_builds_that_imitate_other_firmware_are_still_mujina():
    replies = nano(**{'api/system/info': AXEOS_LOOKALIKE})
    with web(replies), original():
        body, _ = connection_test.check_connection({'make': 'avalon', 'ip_address': IP})
        found = discovery._probe_http(IP)
    assert body['protocol'] == PROTOCOL_MUJINA
    assert (found['make'], found['protocol']) == ('avalon', PROTOCOL_MUJINA)


def test_discovery_still_finds_a_bitaxe():
    with web({'api/system/info': {'hostname': 'bitaxe', 'ASICModel': 'BM1370'}}):
        assert discovery._probe_http(IP)['make'] == 'bitaxe'


def test_custom_port_of_the_original_firmware_is_kept():
    with web({}), original() as sock:
        body, _ = connection_test.check_connection(
            {'make': 'avalon', 'ip_address': IP, 'protocol': 'cgminer_tcp', 'port': 5028})
    assert body['port'] == 5028
    sock.return_value.connect.assert_called_once_with((IP, 5028))


def test_connection_test_rejects_an_unknown_protocol():
    assert connection_test.check_connection({'make': 'avalon', 'ip_address': IP, 'protocol': 'x'})[1] == 400


def test_discovery():
    with web(nano()):
        found = discovery._probe_http(IP)
    assert (found['make'], found['protocol'], found['port'], found['ip_address']) == ('avalon', PROTOCOL_MUJINA, 80, IP)


def test_discovery_asks_a_silent_address_only_once():
    with patch('requests.get', side_effect=requests.exceptions.ConnectTimeout()) as get:
        assert discovery._probe_http(IP) is None
    assert get.call_count == 1


TUNER = 'api/v0/boards/nano3s-0/tuner'
FAN = 'api/v0/boards/nano3s-0/fan'


def control_state(**changes):
    return snapshot(nano(**changes)).system.details['control_state']


def test_control_state_of_firmware_that_does_not_report_the_fan_mode():
    state = control_state(**{TUNER: {'enabled': True, 'profile': 'balanced', 'target': None}, FAN: 405})
    assert state == {'fan': {'mode': None, 'percent': 45}, 'profile': 'balanced', 'paused': False}


@pytest.mark.parametrize('fan, expected', [
    ({'auto': True, 'percent': 30}, {'mode': 'auto', 'percent': 45}),
    ({'auto': False, 'percent': 60}, {'mode': 'fixed', 'percent': 60}),
])
def test_control_state_fan_mode(fan, expected):
    assert control_state(**{FAN: fan})['fan'] == expected


@pytest.mark.parametrize('tuner', [
    {'enabled': False, 'profile': 'quiet'},
    {'enabled': True, 'profile': None, 'target': {'axis': 'power', 'value': 100}},
])
def test_control_state_without_a_profile(tuner):
    assert control_state(**{TUNER: tuner})['profile'] is None


@pytest.mark.parametrize('failure', [500, HTML, requests.exceptions.ReadTimeout()])
def test_failing_control_reads_do_not_hide_the_miner(failure):
    snap = snapshot(nano(**{TUNER: failure, FAN: failure}))
    assert snap.mining.hashrate_ghs == 5370
    assert snap.system.details['control_state']['profile'] is None


def test_diagnostics_read_every_endpoint():
    response = MagicMock(ok=True, status_code=200)
    response.__enter__.return_value = response
    response.iter_content.side_effect = lambda chunk_size: iter([b'{}'])
    with patch.object(diagnostics.requests, 'get', return_value=response):
        replies = diagnostics.read_miner(
            {'make': 'avalon', 'protocol': PROTOCOL_MUJINA, 'ip_address': IP, 'port': 80})
    assert [label for label, _, _ in replies] == [f'GET /{path}' for path in PATHS]

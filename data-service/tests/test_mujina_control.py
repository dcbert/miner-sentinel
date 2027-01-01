"""Controls of the Avalon Nano 3S with Mujina firmware, against a fake miner and a fake clock."""

import json
import threading
from unittest.mock import MagicMock, patch

import pytest
import requests
import urllib3
from collectors.mujina_collector import PROTOCOL_MUJINA

from control import mujina
from control.capabilities import capabilities_for_make, event_type_for_action
from control.dispatcher import execute_control

IP = '192.0.2.11'
MINER = 'api/v0/miner'
POOL = 'api/v0/pool'
REBOOT = 'api/v0/reboot'
BOARD = 'api/v0/boards/nano3s-0'
TUNER = f'{BOARD}/tuner'
OFF = {'enabled': False, 'profile': None, 'target': None}
OLD_POOL = {'url': 'stratum+tcp://old.example:3333', 'user': 'me', 'password_set': True}


def on(profile, target=None):
    return {'enabled': True, 'profile': profile, 'target': target}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def monotonic(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class Miner:
    """Answers requests.request and notes every write."""

    def __init__(self, clock):
        self.clock = clock
        self.replies = {
            ('GET', MINER): {'uptime_secs': 1, 'boards': [{'name': 'nano3s-0'}]},
            ('GET', TUNER): on('balanced'),
            ('GET', POOL): OLD_POOL,
        }
        self.writes = []
        self.times = []
        self.takes_profiles = True

    def request(self, method, url, **kwargs):
        assert kwargs['allow_redirects'] is False
        assert 0 < kwargs['timeout'] <= 5
        assert 'headers' not in kwargs
        host, path = url.removeprefix('http://').split('/', 1)
        assert host == IP
        if method != 'GET':
            self.writes.append((method, path, kwargs.get('json')))
            self.times.append(self.clock.now)
        reply = self.replies.get((method, path), 200)
        if isinstance(reply, Exception):
            raise reply
        if isinstance(reply, int):
            response = MagicMock(status_code=reply, text='')
            response.json.side_effect = requests.exceptions.JSONDecodeError('Expecting value', '', 0)
        else:
            response = MagicMock(status_code=200, text=json.dumps(reply))
            response.json.return_value = reply
        if (method, path) == ('PATCH', TUNER) and reply == 200 and self.takes_profiles:
            self.replies['GET', TUNER] = on(kwargs['json']['profile'])
        return response


@pytest.fixture
def clock(monkeypatch):
    fake = Clock()
    monkeypatch.setattr(mujina, 'time', fake)
    monkeypatch.setattr(mujina, '_slots', {})
    return fake


@pytest.fixture
def miner(clock, monkeypatch):
    fake = Miner(clock)
    monkeypatch.setattr(mujina.requests, 'request', fake.request)
    with patch('socket.socket', side_effect=AssertionError('no cgminer')):
        yield fake


def run(action, **params):
    return execute_control(
        make='avalon', ip_address=IP, port=80, protocol=PROTOCOL_MUJINA, action=action, params=params)


def test_capabilities():
    caps = capabilities_for_make('avalon', PROTOCOL_MUJINA)
    assert {name for name, supported in caps.items() if supported} == {
        'reboot', 'fan', 'pause', 'resume', 'set_pool', 'profile'}
    original = capabilities_for_make('avalon', 'cgminer_tcp')
    assert original['workmode'] is True
    assert original['profile'] is False
    assert caps.keys() == original.keys()
    assert not any(capabilities_for_make('bitaxe', PROTOCOL_MUJINA).values())
    assert event_type_for_action('profile') == 'profile_changed'


@pytest.mark.parametrize('action, params, write, result', [
    ('reboot', {}, ('POST', REBOOT, None), None),
    ('fan', {'auto': True}, ('PATCH', f'{BOARD}/fan', {'mode': 'auto'}), {'percent': None, 'auto': True}),
    ('fan', {'auto': False, 'percent': 40},
     ('PATCH', f'{BOARD}/fan', {'mode': 'manual', 'manual_duty_percent': 40}), {'percent': 40, 'auto': False}),
    ('fan', {'percent': 5},
     ('PATCH', f'{BOARD}/fan', {'mode': 'manual', 'manual_duty_percent': 15}), {'percent': 15, 'auto': False}),
    ('fan', {'percent': 150},
     ('PATCH', f'{BOARD}/fan', {'mode': 'manual', 'manual_duty_percent': 100}), {'percent': 100, 'auto': False}),
    ('pause', {}, ('PATCH', f'{BOARD}/pause', {'paused': True}), None),
    ('resume', {}, ('PATCH', f'{BOARD}/pause', {'paused': False}), None),
    ('profile', {'profile': 'max_hash'},
     ('PATCH', TUNER, {'profile': 'max_hash'}), {'profile': 'max_hash', 'label': 'Max hash'}),
])
def test_each_action_sends_one_exact_request(miner, action, params, write, result):
    with patch('control.dispatcher.AvalonControlAdapter') as cgminer:
        reply = run(action, **params)
    cgminer.assert_not_called()
    assert miner.writes == [write]
    assert (reply['ok'], reply['action'], reply.get('params')) == (True, action, result)
    assert reply['event_type'] == event_type_for_action(action)


@pytest.mark.parametrize('action', ['frequency', 'voltage', 'workmode'])
def test_actions_the_firmware_does_not_have(miner, action):
    with pytest.raises(ValueError, match='not supported'):
        run(action, mode=1, mhz=500, millivolts=1200)
    assert miner.writes == []


def test_board_name_is_quoted(miner):
    miner.replies['GET', MINER] = {'boards': [{'name': 'a/b c'}]}
    run('pause')
    assert miner.writes[0][1] == 'api/v0/boards/a%2Fb%20c/pause'


def test_no_board(miner):
    miner.replies['GET', MINER] = {'boards': []}
    with pytest.raises(RuntimeError, match='no hash board'):
        run('pause')


@pytest.mark.parametrize('tuner', [OFF, {}, 500, 405, 200, requests.exceptions.ReadTimeout()])
def test_slow_fixed_fan_needs_the_tuner(miner, tuner):
    miner.replies['GET', TUNER] = tuner
    with pytest.raises(ValueError, match='below 50 %'):
        run('fan', auto=False, percent=49)
    assert miner.writes == []
    run('fan', auto=False, percent=50)
    run('fan', auto=True)
    assert len(miner.writes) == 2


@pytest.mark.parametrize('params', [{'auto': False}, {'auto': False, 'percent': 'fast'}])
def test_fixed_fan_without_a_speed(miner, params):
    with pytest.raises(ValueError, match='requires a percent'):
        run('fan', **params)
    assert miner.writes == []


def test_same_profile_is_not_sent_again(miner):
    assert run('profile', profile='balanced')['ok'] is True
    assert miner.writes == []


@pytest.mark.parametrize('tuner', [OFF, on('balanced', {'axis': 'power', 'value': 100})])
def test_profile_is_sent_when_it_is_not_in_use(miner, tuner):
    miner.replies['GET', TUNER] = tuner
    run('profile', profile='balanced')
    assert miner.writes == [('PATCH', TUNER, {'profile': 'balanced'})]


def test_profile_the_miner_did_not_take(miner, clock):
    miner.takes_profiles = False
    with pytest.raises(RuntimeError, match='has not confirmed the profile Quiet'):
        run('profile', profile='quiet')
    assert clock.now == 1006


def test_reading_the_profile_back_keeps_the_time_limit(miner, clock):
    run('resume')
    with patch.object(mujina, 'READ_BACK_ATTEMPTS', 100), \
            patch.object(mujina.MujinaControlAdapter, '_has_profile', return_value=False), \
            pytest.raises(RuntimeError, match='has not confirmed'):
        run('profile', profile='quiet')
    assert clock.now <= 1020


@pytest.mark.parametrize('profile', [None, '', 'off', 'Balanced', ['quiet']])
def test_unknown_profile(miner, profile):
    with pytest.raises(ValueError, match='profile must be one of'):
        run('profile', profile=profile)
    assert miner.writes == []


@pytest.mark.parametrize('url, user, password, sent', [
    ('new.example:3333', 'me', 'hunter2', {'password': 'hunter2'}),
    ('new.example:3333', 'me', None, {'password': ''}),
    ('old.example:3333', 'other', None, {'password': ''}),
    ('old.example:3333', 'me', None, {}),
    ('old.example:3333', 'me', 'hunter2', {'password': 'hunter2'}),
])
def test_pool_password(miner, caplog, url, user, password, sent):
    caplog.set_level('DEBUG')
    reply = run('set_pool', stratum_url=url, stratum_user=user, stratum_password=password, restart=True)
    full = f'stratum+tcp://{url}'
    assert miner.writes == [('PATCH', POOL, {'url': full, 'user': user} | sent)]
    assert reply['params'] == {'stratumURL': full, 'stratumUser': user}
    assert 'hunter2' not in caplog.text + json.dumps(reply)


@pytest.mark.parametrize('failure', [500, 200, 401, requests.exceptions.ConnectTimeout()])
def test_pool_is_not_changed_when_the_current_one_is_unknown(miner, failure):
    miner.replies['GET', POOL] = failure
    with pytest.raises(RuntimeError, match='nothing was changed'):
        run('set_pool', stratum_url='new.example:3333', stratum_user='me')
    assert miner.writes == []


def test_refused_pool_change_does_not_repeat_the_reply(miner):
    miner.replies['PATCH', POOL] = 400
    with pytest.raises(RuntimeError) as error:
        run('set_pool', stratum_url='new.example:3333', stratum_user='me', stratum_password='hunter2')
    assert str(error.value) == 'The miner answered with HTTP 400.'


@pytest.mark.parametrize('url', [
    'pool.example:3333/path', 'pool.example:3333#x', 'pool.example:3333?a=b', 'me:secret@pool.example:3333',
    'stratum+ssl://pool.example:3333', 'http://pool.example:3333', 'pool.example', 'pool.example:0',
    'pool.example:99999', 'pool.example:abc', ':3333', 'stratum+tcp://', 'pool.exam ple:3333', 'a:1\nb:2',
])
def test_refused_pool_urls(miner, url):
    with pytest.raises(ValueError):
        run('set_pool', stratum_url=url, stratum_user='me')
    assert miner.writes == []


@pytest.mark.parametrize('user, password', [('me\n1.weight=100', None), ('me', 'x\ny')])
def test_line_breaks_cannot_reach_the_pool_file(miner, user, password):
    with pytest.raises(ValueError, match='line breaks'):
        run('set_pool', stratum_url='new.example:3333', stratum_user=user, stratum_password=password)
    assert miner.writes == []


def test_pool_scheme_in_capitals(miner):
    run('set_pool', stratum_url='STRATUM+TCP://pool.example:3333/', stratum_user='me')
    assert miner.writes[0][2]['url'] == 'stratum+tcp://pool.example:3333'


def test_commands_wait_until_the_previous_one_was_taken(miner):
    run('pause')
    run('fan', auto=True)
    run('resume')
    run('fan', auto=True)
    assert miner.times == [1000, 1008, 1016, 1026]


def test_reboot_waits_but_the_pool_does_not(miner):
    run('pause')
    run('set_pool', stratum_url='new.example:3333', stratum_user='me')
    run('reboot')
    assert miner.times == [1000, 1000, 1008]


def test_reading_does_not_hold_the_next_command(miner, clock):
    run('profile', profile='balanced')
    run('pause')
    assert miner.times == [1000]


def test_a_command_without_reply_still_holds_the_next_one(miner):
    miner.replies['PATCH', f'{BOARD}/pause'] = requests.exceptions.ReadTimeout()
    with pytest.raises(requests.exceptions.ReadTimeout):
        run('pause')
    run('fan', auto=True)
    assert miner.times == [1000, 1008]


def test_other_miners_do_not_wait(clock):
    assert mujina._slot_for('192.0.2.1') is not mujina._slot_for('192.0.2.2')
    assert mujina._slot_for('192.0.2.1') is mujina._slot_for('192.0.2.1')


def test_busy_miner(miner, monkeypatch):
    monkeypatch.setattr(mujina, 'SLOT_WAIT_SECONDS', 0.01)
    slot = mujina._slot_for(IP)
    with slot.lock, pytest.raises(RuntimeError, match='Try again'):
        run('pause')
    slot.free_at = 1005
    with pytest.raises(RuntimeError, match='Try again'):
        run('pause')
    assert miner.writes == []
    assert not slot.lock.locked()


def test_commands_at_the_same_time_are_sent_one_by_one(miner):
    threads = [threading.Thread(target=run, args=('pause',)) for _ in range(3)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(5)
    assert [b - a >= 5 for a, b in zip(miner.times, miner.times[1:])] == [True, True]


@pytest.mark.parametrize('status, text', [
    (401, 'API token'), (404, 'does not support'), (405, 'does not support'), (501, 'does not support'),
    (302, 'HTTP 302'), (500, 'HTTP 500'),
])
def test_refusals(miner, status, text):
    miner.replies['PATCH', f'{BOARD}/pause'] = status
    with pytest.raises(RuntimeError, match=text):
        run('pause')


def test_reboot_that_drops_the_connection(miner):
    miner.replies['POST', REBOOT] = requests.exceptions.ConnectionError(
        urllib3.exceptions.ProtocolError('Connection aborted.'))
    assert run('reboot')['ok'] is True


def test_reboot_of_a_miner_that_is_off(miner):
    miner.replies['POST', REBOOT] = requests.exceptions.ConnectionError('Connection refused')
    with pytest.raises(requests.exceptions.ConnectionError):
        run('reboot')

"""Guards around an auto-tune run: carried originals, manual writes, waits and a database outage."""

import threading
from unittest.mock import MagicMock

import psycopg2
import pytest
from test_tuner import FAST, LIMITS, FakeAxe, FakeStore, make_tuner

from control.tune_service import TuneManager
from control.tuner import BitaxeDriver

DEVICE = {'make': 'bitaxe', 'device_id': 'x', 'ip_address': '10.0.0.1', 'port': 80, 'is_active': True, 'name': 'x'}


def _manager(dev, store=None):
    store = store or FakeStore()
    return TuneManager(store, driver_factory=lambda *a: BitaxeDriver(dev), sleep=lambda s: None), store


def _earlier_run(store, status, restored):
    rid = store.create(make='bitaxe', device_id='x', goal='hashrate', limits=LIMITS, timing=FAST)
    store.runs[rid].update(
        status=status, restored=restored, original={'frequency': 525.0, 'voltage': 1100},
        steps=[{'frequency': 690, 'voltage': 1250}],
    )


@pytest.mark.parametrize('status', ['failed', 'cancelled', 'interrupted', 'completed'])
def test_new_run_keeps_the_original_of_an_unrestored_run(status):
    dev = FakeAxe(freq=690, volt=1250, temp_per_mhz=0.01)
    mgr, store = _manager(dev)
    _earlier_run(store, status, restored=False)
    out = mgr.start(DEVICE, 'hashrate', {'max_temp_c': 30}, FAST)
    mgr.join('bitaxe', 'x', 10)
    assert store.runs[out['run_id']]['original'] == {'frequency': 525.0, 'voltage': 1100}
    assert (dev.freq, dev.volt) == (525.0, 1100.0)


@pytest.mark.parametrize('restored', [True, None])
def test_new_run_reads_the_device_when_the_earlier_run_was_not_left_behind(restored):
    dev = FakeAxe(freq=550, volt=1150, temp_per_mhz=0.01)
    mgr, store = _manager(dev)
    _earlier_run(store, 'completed', restored)
    out = mgr.start(DEVICE, 'hashrate', None, FAST)
    mgr.join('bitaxe', 'x', 10)
    assert store.runs[out['run_id']]['original'] == {'frequency': 550.0, 'voltage': 1150}


@pytest.fixture
def control(monkeypatch):
    import app as service

    mgr, store = _manager(FakeAxe())
    execute = MagicMock(return_value={})
    monkeypatch.setattr(service, 'tune_manager', mgr)
    monkeypatch.setattr(service, '_lookup_device', lambda make, device_id: dict(DEVICE))
    monkeypatch.setattr(service, 'execute_control', execute)
    client = service.app.test_client()

    mgr.work = lambda: mgr._active.__setitem__(('bitaxe', 'x'), (MagicMock(), threading.Event()))

    def post(action):
        return client.post('/control', json={'make': 'bitaxe', 'device_id': 'x', 'action': action})

    return post, store, execute, mgr


@pytest.mark.parametrize('action', ['frequency', 'voltage', 'workmode', 'reboot', 'set_pool'])
@pytest.mark.parametrize('status', ['running', 'restoring'])
def test_manual_writes_are_refused_during_a_run(control, action, status):
    post, store, execute, mgr = control
    _earlier_run(store, status, restored=None)
    mgr.work()
    reply = post(action)
    assert reply.status_code == 409
    assert 'auto-tune' in reply.get_json()['error'].lower()
    execute.assert_not_called()


@pytest.mark.parametrize('action,status', [
    ('pause', 'running'), ('fan', 'running'), ('frequency', 'completed'), ('reboot', 'cancelled'),
])
def test_other_controls_still_work(control, action, status):
    post, store, execute, mgr = control
    _earlier_run(store, status, restored=None)
    if status == 'running':
        mgr.work()
    assert post(action).status_code == 200
    execute.assert_called_once()


class Slow(FakeAxe):
    """Takes a new setting only after a restart, and heats up while it has not."""

    def __init__(self, hot=None, **kw):
        super().__init__(temp_per_mhz=0.01, lag_until_restart=True, **kw)
        self.hot = hot
        self.down = 0

    def reboot(self):
        super().reboot()
        self.down = 6 if self.hot == 'restarting' else 4

    def get_info(self):
        info = super().get_info()
        if self.hot == 'applying' and self.pending:
            info['temp'] = 90
        if self.down:
            self.down -= 1
            if self.hot != 'restarting':
                return {**info, 'temp': -1, 'frequency': 0}
            return {**info, 'temp': 90, 'frequency': 0}
        return info


@pytest.mark.parametrize('phase', ['applying', 'restarting'])
def test_breach_while_waiting_stops_the_run_and_restores(phase):
    dev = Slow(hot=phase)
    tuner, store, rid = make_tuner(dev)
    tuner.run()
    run = store.runs[rid]
    assert run['status'] == 'aborted'
    assert 'chip temperature' in run['error']
    assert run['steps'][-1]['status'] == 'limit'
    assert run['restored'] is True
    assert (dev.freq, dev.volt) == (525.0, 1100.0)


def test_a_rebooting_miner_is_not_a_breach():
    dev = Slow()
    tuner, store, rid = make_tuner(dev)
    tuner.timing = {**FAST, 'restart_timeout_s': 10}
    tuner.run()
    assert store.runs[rid]['status'] == 'completed'
    assert store.runs[rid]['steps'][0]['status'] == 'ok'


class Outage(FakeStore):
    """The database goes away when the best step is being saved and comes back later."""

    def __init__(self, failures):
        super().__init__()
        self.left = failures

    def update(self, run_id, finished=False, **fields):
        if (finished or 'result' in fields) and self.left:
            self.left -= 1
            raise psycopg2.OperationalError('database is down')
        super().update(run_id, finished=finished, **fields)


def test_final_save_is_retried_until_the_database_is_back():
    dev = FakeAxe(temp_per_mhz=0.01)
    store = Outage(failures=8)
    tuner, _, rid = make_tuner(dev, store=store)
    tuner.run()
    run = store.runs[rid]
    assert run['status'] == 'completed'
    assert run['result']['applied'] == 'best'
    assert run['steps'][-1]['status'] == 'ok'
    assert dev.freq == 690

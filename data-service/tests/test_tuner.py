"""Auto-tune and limit tests. Only fakes: nothing here talks to a real miner."""

import threading
from unittest.mock import MagicMock, patch

import pytest

from control.dispatcher import execute_control
from control.limits import check_frequency, check_voltage, parse_asic_limits
from control.tune_service import Busy, NotFound, TuneManager
from control.tuner import AvalonDriver, BitaxeDriver, Tuner, default_timing

GAMMA = {
    'ASICModel': 'BM1370', 'deviceModel': 'Gamma', 'asicCount': 1,
    'defaultFrequency': 525, 'frequencyOptions': [400, 490, 525, 550, 600, 625, 690],
    'defaultVoltage': 1150, 'voltageOptions': [1000, 1060, 1100, 1150, 1200, 1250],
}
NERD = {
    'ASICModel': 'BM1370', 'deviceModel': 'NerdQAxe++', 'asicCount': 4,
    'defaultFrequency': 600, 'defaultVoltage': 1150,
    'absMaxFrequency': 800, 'absMinVoltage': 1050, 'absMaxVoltage': 1400,
    'frequencyOptions': [500, 515, 525, 550, 575, 590, 600],
    'voltageOptions': [1120, 1130, 1140, 1150, 1160, 1170, 1180, 1190, 1200],
}


class FakeAxe:
    """AxeOS device whose temperature rises with frequency and voltage."""

    def __init__(self, asic=GAMMA, freq=525.0, volt=1100, temp_per_mhz=0.12, cores=2040,
                 max_power=40, lag_until_restart=False):
        self.asic = asic
        self.freq, self.volt = freq, volt
        self.temp_per_mhz = temp_per_mhz
        self.cores = cores
        self.max_power = max_power
        self.lag = lag_until_restart
        self.pending = None
        self.patches = []
        self.restarts = 0
        self.fail_reads = 0
        self.fail_apply = False
        self.hash_factor = lambda f, v: 1.0
        self.read_count = 0
        self.reads_before_hot = None

    def get_asic(self):
        return self.asic

    def get_limits(self):
        return parse_asic_limits(self.asic)

    def set_frequency_voltage(self, mhz, mv):
        if self.fail_apply:
            raise RuntimeError('boom')
        self.patches.append((float(mhz), int(mv)))
        if self.lag and not self.restarts:
            self.pending = (float(mhz), float(mv))
        else:
            self.freq, self.volt = float(mhz), float(mv)

    def reboot(self):
        self.restarts += 1
        if self.pending:
            self.freq, self.volt = self.pending
            self.pending = None

    def get_info(self):
        self.read_count += 1
        if self.fail_reads:
            self.fail_reads -= 1
            raise RuntimeError('timeout')
        temp = 40 + self.temp_per_mhz * (self.freq - 400) + (self.volt - 1000) * 0.02
        asics = self.asic['asicCount']
        hr = self.freq * self.cores * asics / 1000.0 * self.hash_factor(self.freq, self.volt)
        return {
            'frequency': self.freq, 'coreVoltage': self.volt, 'coreVoltageActual': self.volt - 5,
            'temp': temp, 'vrTemp': temp + 5, 'power': 12 + (self.freq - 400) * 0.05,
            'hashRate': hr, 'maxPower': self.max_power, 'smallCoreCount': self.cores,
            'sharesAccepted': 100 + self.read_count, 'sharesRejected': 1,
        }


NOT_NULL_FIELDS = ('status', 'goal', 'limits', 'timing', 'original', 'steps', 'result', 'error')


class FakeStore:
    def __init__(self):
        self.runs = {}
        self.events = []
        self._next = 1

    def create(self, *, make, device_id, goal, limits, timing):
        rid = self._next
        self._next += 1
        self.runs[rid] = {'id': rid, 'device_make': make, 'device_key': device_id, 'status': 'running',
                          'goal': goal, 'limits': limits, 'timing': timing, 'original': {}, 'steps': [],
                          'result': {}, 'error': '', 'restored': None}
        return rid

    def update(self, run_id, finished=False, **fields):
        for key in NOT_NULL_FIELDS:
            assert fields.get(key, '') is not None, f'{key} is NOT NULL in tuning_runs'
        if run_id in self.runs:
            self.runs[run_id].update(fields)

    def log_event(self, run_id, event_type, severity, message, payload):
        self.events.append((event_type, severity, message))

    def latest(self, make, device_id):
        mine = [r for r in self.runs.values() if r['device_make'] == make and r['device_key'] == device_id]
        return mine[-1] if mine else None

    def unfinished(self):
        return [dict(r, ip_address='10.0.0.1', port=80) for r in self.runs.values()
                if r['status'] in ('running', 'restoring')]


LIMITS = {'max_temp_c': 65.0, 'max_vr_temp_c': 80.0, 'max_power_w': None}
FAST = {**default_timing(), 'settle_s': 2, 'sample_s': 3, 'poll_s': 1,
        'apply_timeout_s': 2, 'restart_timeout_s': 2}


def make_tuner(dev, goal='hashrate', limits=None, store=None, cancel=None):
    driver = BitaxeDriver(dev)
    store = store or FakeStore()
    rid = store.create(make='bitaxe', device_id='x', goal=goal, limits=limits or LIMITS, timing=FAST)
    tuner = Tuner(driver=driver, store=store, run_id=rid, goal=goal, limits=limits or LIMITS,
                  timing=FAST, cancel=cancel or threading.Event(), sleep=lambda s: None)
    return tuner, store, rid


class TestLimits:
    def test_gamma(self):
        lim = parse_asic_limits(GAMMA)
        assert (lim['min_frequency'], lim['max_frequency']) == (400, 690)
        assert (lim['min_voltage'], lim['max_voltage']) == (1000, 1250)
        assert lim['default_frequency'] == 525 and lim['default_voltage'] == 1150

    def test_absolute_limits_never_widen_the_options(self):
        lim = parse_asic_limits(NERD)
        assert lim['max_frequency'] == 600
        assert lim['max_voltage'] == 1200
        assert lim['min_voltage'] == 1120

    def test_absolute_limits_can_narrow(self):
        lim = parse_asic_limits({**NERD, 'absMaxFrequency': 575, 'absMaxVoltage': 1150})
        assert lim['max_frequency'] == 575
        assert lim['frequency_options'][-1] == 575
        assert lim['voltage_options'][-1] == 1150

    def test_no_options_is_an_error(self):
        with pytest.raises(ValueError):
            parse_asic_limits({'ASICModel': 'x'})

    def test_checks(self):
        lim = parse_asic_limits(GAMMA)
        check_frequency(lim, 450)
        check_voltage(lim, 1175)
        with pytest.raises(ValueError):
            check_frequency(lim, 800)
        with pytest.raises(ValueError):
            check_frequency(lim, 100)
        with pytest.raises(ValueError):
            check_voltage(lim, 1400)


class TestServerSideValidation:
    def _run(self, action, params):
        adapter = MagicMock()
        adapter.get_limits.return_value = parse_asic_limits(GAMMA)
        with patch('control.dispatcher.BitaxeControlAdapter', return_value=adapter):
            try:
                return adapter, execute_control(
                    make='bitaxe', ip_address='10.0.0.1', port=80, action=action, params=params)
            except Exception as exc:  # noqa: BLE001
                return adapter, exc

    def test_refuses_frequency_above_limit(self):
        adapter, out = self._run('frequency', {'mhz': 900})
        assert isinstance(out, ValueError)
        adapter.set_frequency.assert_not_called()

    def test_refuses_voltage_above_limit(self):
        adapter, out = self._run('voltage', {'millivolts': 1400})
        assert isinstance(out, ValueError)
        adapter.set_voltage.assert_not_called()

    def test_accepts_in_range(self):
        adapter, out = self._run('frequency', {'mhz': 550})
        adapter.set_frequency.assert_called_once_with(550.0)

    def test_refuses_when_limits_unreadable(self):
        adapter = MagicMock()
        adapter.get_limits.side_effect = RuntimeError('down')
        with patch('control.dispatcher.BitaxeControlAdapter', return_value=adapter):
            with pytest.raises(RuntimeError):
                execute_control(make='bitaxe', ip_address='x', port=80, action='voltage',
                                params={'millivolts': 1100})
        adapter.set_voltage.assert_not_called()


class TestTuner:
    def test_climbs_all_steps_and_applies_best(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        run = store.runs[rid]
        assert run['status'] == 'completed'
        assert [s['status'] for s in run['steps']] == ['ok'] * 5
        assert (dev.freq, dev.volt) == (690, 1250) or (dev.freq, dev.volt) == dev.patches[-1]
        assert dev.freq == 690
        assert run['original'] == {'frequency': 525.0, 'voltage': 1100}
        assert any(e[0] == 'tune_started' for e in store.events)
        assert sum(1 for e in store.events if e[0] == 'tune_step') == 5
        assert store.events[-1][0] == 'tune_finished'

    def test_steps_start_at_stock_and_stay_in_options(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        steps = store.runs[rid]['steps']
        assert (steps[0]['frequency'], steps[0]['voltage']) == (525, 1150)
        for f, v in dev.patches:
            assert f in GAMMA['frequencyOptions'] and v in GAMMA['voltageOptions']
        freqs = [s['frequency'] for s in steps]
        assert freqs == sorted(freqs)

    def test_never_above_option_list_even_if_abs_max_is_higher(self):
        dev = FakeAxe(asic=NERD, freq=600, volt=1150, temp_per_mhz=0.001)
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        assert dev.patches
        assert max(f for f, _ in dev.patches) <= 600
        assert max(v for _, v in dev.patches) <= 1200

    def test_temperature_breach_stops_climb_and_applies_previous_best(self):
        dev = FakeAxe(temp_per_mhz=0.1)
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        run = store.runs[rid]
        statuses = [s['status'] for s in run['steps']]
        assert statuses[-1] == 'limit'
        assert 'chip temperature' in run['steps'][-1]['reason']
        assert run['status'] == 'completed'
        best = max((s for s in run['steps'] if s['status'] == 'ok'), key=lambda s: s['hashrate_ghs'])
        assert dev.freq == best['frequency']
        assert dev.freq < run['steps'][-1]['frequency']

    def test_breach_is_caught_at_the_first_hot_reading_even_while_settling(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev)
        real = tuner.driver.read_sample
        calls = {'n': 0}

        def sample():
            calls['n'] += 1
            d = real()
            if calls['n'] == 6:
                d['temp_c'] = 70.0
            return d
        tuner.driver.read_sample = sample
        tuner.run()
        steps = store.runs[rid]['steps']
        assert [s['status'] for s in steps] == ['ok', 'limit']
        assert calls['n'] == 6
        assert (dev.freq, dev.volt) == (525.0, 1150)

    def test_vr_temperature_breach(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        orig = dev.get_info
        dev.get_info = lambda: {**orig(), 'vrTemp': 85} if dev.freq >= 550 else orig()
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        assert 'VR temperature' in store.runs[rid]['steps'][-1]['reason']

    def test_power_limit_defaults_to_device_max_power(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev, limits={**LIMITS, 'max_power_w': 15})
        tuner.run()
        assert store.runs[rid]['steps'][-1]['status'] == 'limit'
        assert 'power' in store.runs[rid]['steps'][-1]['reason']

    def test_low_hashrate_stops_the_step(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        dev.hash_factor = lambda f, v: 0.2 if f >= 600 else 1.0
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        steps = store.runs[rid]['steps']
        assert steps[-1]['status'] == 'low_hashrate'
        assert store.runs[rid]['status'] == 'completed'
        assert dev.freq < 600

    def test_two_failed_reads_restore_original_and_stop(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev)
        real = tuner.driver.read_sample
        calls = {'n': 0}

        def sample():
            calls['n'] += 1
            if calls['n'] in (2, 3):
                raise RuntimeError('timeout')
            return real()
        tuner.driver.read_sample = sample
        tuner.run()
        run = store.runs[rid]
        assert run['status'] == 'failed'
        assert 'did not answer' in run['error']
        assert (dev.freq, dev.volt) == (525.0, 1100.0)
        assert run['restored'] is True
        assert run['steps'][-1]['status'] == 'interrupted'

    def test_one_failed_read_is_tolerated(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev)
        real = tuner.driver.read_sample
        calls = {'n': 0}

        def sample():
            calls['n'] += 1
            if calls['n'] == 2:
                raise RuntimeError('timeout')
            return real()
        tuner.driver.read_sample = sample
        tuner.run()
        assert store.runs[rid]['status'] == 'completed'

    def test_cancel_restores_original(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        cancel = threading.Event()
        tuner, store, rid = make_tuner(dev, cancel=cancel)
        n = {'c': 0}

        def sleep(_):
            n['c'] += 1
            if n['c'] == 8:
                cancel.set()
        tuner._sleep = sleep
        tuner.run()
        run = store.runs[rid]
        assert run['status'] == 'cancelled'
        assert run['restored'] is True
        assert (dev.freq, dev.volt) == (525.0, 1100.0)

    def test_exception_restores_original(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        real = dev.set_frequency_voltage
        calls = {'n': 0}

        def flaky(f, v):
            calls['n'] += 1
            if calls['n'] == 3:
                raise RuntimeError('boom')
            return real(f, v)
        dev.set_frequency_voltage = flaky
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        run = store.runs[rid]
        assert run['status'] == 'failed'
        assert (dev.freq, dev.volt) == (525.0, 1100.0)

    def test_not_applied_triggers_restart(self):
        dev = FakeAxe(temp_per_mhz=0.01, lag_until_restart=True)
        tuner, store, rid = make_tuner(dev)
        tuner.run()
        assert dev.restarts >= 1
        assert store.runs[rid]['steps'][0]['status'] == 'ok'

    def test_efficiency_goal_picks_lowest_joules_per_terahash(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        dev.hash_factor = lambda f, v: 1.0 if f <= 550 else 0.6
        tuner, store, rid = make_tuner(dev, goal='efficiency', limits={**LIMITS, 'max_power_w': 100})
        tuner.run()
        steps = [s for s in store.runs[rid]['steps'] if s['status'] == 'ok']
        best = min(steps, key=lambda s: s['efficiency_j_th'])
        assert dev.freq == best['frequency']

    def test_breach_on_first_step_restores_original(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        tuner, store, rid = make_tuner(dev, limits={**LIMITS, 'max_temp_c': 30})
        tuner.run()
        run = store.runs[rid]
        assert run['status'] == 'aborted'
        assert (dev.freq, dev.volt) == (525.0, 1100.0)


class FakeAvalon:
    """Answers with a delay: the new work mode and its temperature show after a few replies."""

    def __init__(self, lag=2):
        self.mode = self.shown = 2
        self.lag, self.stale = lag, 0
        self.sets = []

    def set_workmode(self, mode):
        self.sets.append(mode)
        self.shown, self.stale = self.mode, self.lag
        self.mode = mode

    def _socket_request(self, command, parameter=None):
        mode = self.mode
        if command == 'estats' and self.stale:
            self.stale -= 1
            mode = self.shown
        temp = 55 + mode * 6
        if command == 'estats':
            return {
                'STATUS': [{'STATUS': 'S', 'Msg': 'CGMiner stats'}],
                'STATS': [{'ID': 'AVALON0', 'MM ID0': f'WORKMODE[{mode}] OTemp[{temp}] MPO[{60 + mode * 20}] Freq[460] GHSspd[{4000 + mode * 1000}]'}],
            }
        if command == 'summary':
            return {'SUMMARY': [{'MHS 5s': 99_000_000, 'MHS 1m': 60000 + self.mode * 20000, 'Accepted': 5, 'Rejected': 0}]}
        raise AssertionError(command)


class TestAvalon:
    def test_compares_work_modes_and_stops_at_temperature(self):
        dev = FakeAvalon()
        driver = AvalonDriver(dev)
        store = FakeStore()
        rid = store.create(make='avalon', device_id='a', goal='hashrate', limits=LIMITS, timing=FAST)
        Tuner(driver=driver, store=store, run_id=rid, goal='hashrate', limits=LIMITS,
              timing=FAST, cancel=threading.Event(), sleep=lambda s: None).run()
        run = store.runs[rid]
        assert [s['status'] for s in run['steps']] == ['ok', 'ok', 'limit']
        assert dev.mode == 1
        assert run['original'] == {'workmode': 2}

    def test_hashrate_comes_from_chip_speed_not_the_noisy_5s_value(self):
        sample = AvalonDriver(FakeAvalon()).read_sample()
        assert sample['hashrate_ghs'] == 6000.0


class TestManager:
    def _manager(self, dev, store=None):
        store = store or FakeStore()
        mgr = TuneManager(store, driver_factory=lambda make, ip, port: BitaxeDriver(dev),
                          sleep=lambda s: None)
        return mgr, store

    DEVICE = {'make': 'bitaxe', 'device_id': 'x', 'ip_address': '10.0.0.1', 'port': 80}

    def test_start_fills_power_limit_and_finishes(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        mgr, store = self._manager(dev)
        out = mgr.start(self.DEVICE, 'hashrate', None, FAST)
        mgr.join('bitaxe', 'x', 10)
        run = store.runs[out['run_id']]
        assert run['limits']['max_power_w'] == 40
        assert run['status'] == 'completed'

    def test_second_run_is_refused_while_active(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        gate = threading.Event()
        mgr, store = self._manager(dev)
        mgr.sleep = lambda s: gate.wait(5)
        mgr.start(self.DEVICE, 'hashrate', None, FAST)
        with pytest.raises(Busy):
            mgr.start(self.DEVICE, 'hashrate', None, FAST)
        mgr.cancel('bitaxe', 'x')
        gate.set()
        mgr.join('bitaxe', 'x', 10)

    def test_rejects_bad_input(self):
        mgr, _ = self._manager(FakeAxe())
        with pytest.raises(ValueError):
            mgr.start(self.DEVICE, 'fastest', None, None)
        with pytest.raises(ValueError):
            mgr.start(self.DEVICE, 'hashrate', {'max_temp_c': 200}, None)

    def test_cancel_without_run(self):
        mgr, _ = self._manager(FakeAxe())
        with pytest.raises(NotFound):
            mgr.cancel('bitaxe', 'x')

    def test_recover_restores_unfinished_run(self):
        dev = FakeAxe(freq=690, volt=1250)
        mgr, store = self._manager(dev)
        rid = store.create(make='bitaxe', device_id='x', goal='hashrate', limits=LIMITS, timing=FAST)
        store.runs[rid]['original'] = {'frequency': 525.0, 'voltage': 1100}
        mgr.recover(attempts=1, wait_s=0)
        assert (dev.freq, dev.volt) == (525.0, 1100.0)
        assert store.runs[rid]['status'] == 'interrupted'
        assert store.runs[rid]['restored'] is True
        assert store.events[-1][0] == 'tune_finished'

    def test_recover_run_without_saved_settings_changes_nothing(self):
        dev = FakeAxe()
        mgr, store = self._manager(dev)
        rid = store.create(make='bitaxe', device_id='x', goal='hashrate', limits=LIMITS, timing=FAST)
        mgr.recover(attempts=1, wait_s=0)
        assert dev.patches == []
        assert store.runs[rid]['status'] == 'interrupted'

    def test_revert_restores_original_after_completion(self):
        dev = FakeAxe(temp_per_mhz=0.01)
        mgr, store = self._manager(dev)
        out = mgr.start(self.DEVICE, 'hashrate', None, FAST)
        mgr.join('bitaxe', 'x', 10)
        assert dev.freq == 690
        mgr.revert(self.DEVICE)
        assert (dev.freq, dev.volt) == (525.0, 1100.0)
        assert store.runs[out['run_id']]['status'] == 'reverted'

"""Auto-tune safety when the miner goes away or reports unusable values. Only fakes."""

import pytest
from test_tuner import LIMITS, FakeAxe, make_tuner


def _break_reads_and_writes(dev, tuner, failed_writes):
    """The miner stops answering after the first step was applied and comes back later."""
    real_apply = dev.set_frequency_voltage
    state = {'down': False, 'left': failed_writes}

    def apply(f, v):
        if state['down'] and state['left']:
            state['left'] -= 1
            raise RuntimeError('unreachable')
        return real_apply(f, v)

    def sample():
        state['down'] = True
        raise RuntimeError('timeout')

    dev.set_frequency_voltage = apply
    tuner.driver.read_sample = sample


def test_restore_waits_for_a_miner_that_is_briefly_away():
    dev = FakeAxe(temp_per_mhz=0.01)
    tuner, store, rid = make_tuner(dev)
    waits, statuses = [], []
    tuner._sleep = lambda s: (waits.append(s), statuses.append(store.runs[rid]['status']))
    _break_reads_and_writes(dev, tuner, failed_writes=3)
    tuner.run()
    run = store.runs[rid]
    assert run['restored'] is True
    assert (dev.freq, dev.volt) == (525.0, 1100.0)
    assert sum(w for w in waits if w >= 30) >= 90
    assert 'restoring' in statuses
    assert run['status'] == 'failed'


def test_restore_gives_up_and_says_so_when_the_miner_stays_away():
    dev = FakeAxe(temp_per_mhz=0.01)
    tuner, store, rid = make_tuner(dev)
    _break_reads_and_writes(dev, tuner, failed_writes=1000)
    tuner.run()
    assert store.runs[rid]['restored'] is False
    assert store.runs[rid]['status'] == 'failed'
    assert 'could NOT be restored' in store.events[-1][2]


@pytest.mark.parametrize('temp', [-1, 0, float('nan')])
def test_unreadable_chip_temperature_stops_the_run(temp):
    dev = FakeAxe(temp_per_mhz=0.01)
    real = dev.get_info
    dev.get_info = lambda: {**real(), 'temp': temp}
    tuner, store, rid = make_tuner(dev)
    tuner.run()
    assert store.runs[rid]['status'] == 'failed'
    assert (dev.freq, dev.volt) == (525.0, 1100.0)


def test_power_limit_is_not_skipped_when_no_power_is_reported():
    dev = FakeAxe(temp_per_mhz=0.01)
    real = dev.get_info
    dev.get_info = lambda: {**real(), 'power': 0}
    tuner, store, rid = make_tuner(dev, limits={**LIMITS, 'max_power_w': 30})
    tuner.run()
    assert store.runs[rid]['steps'][0]['status'] == 'limit'
    assert (dev.freq, dev.volt) == (525.0, 1100.0)

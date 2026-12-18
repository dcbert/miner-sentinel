"""Guided auto-tune: steps a miner through its own frequency/voltage options.

The engine talks to a driver (one per make) and to a store. Whatever happens,
the settings saved before the run are put back unless the run ends on a step
that was measured and chosen as the best one.
"""

from __future__ import annotations

import logging
import math
import threading
from typing import Any, Callable

from control.avalon import AvalonControlAdapter
from control.bitaxe import BitaxeControlAdapter

logger = logging.getLogger(__name__)

DEFAULT_LIMITS = {'max_temp_c': 65.0, 'max_vr_temp_c': 80.0, 'max_power_w': None}
GOALS = ('hashrate', 'efficiency')
MIN_HASHRATE_RATIO = 0.5
MAX_CONSECUTIVE_READ_FAILURES = 2


class Cancelled(Exception):
    pass


class ReadFailure(Exception):
    """The device did not give a usable reading twice in a row."""


class LimitBreach(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def default_timing() -> dict[str, float]:
    return {
        'settle_s': 300.0,
        'sample_s': 300.0,
        'poll_s': 15.0,
        'apply_timeout_s': 30.0,
        'restart_timeout_s': 180.0,
    }


class BitaxeDriver:
    """AxeOS devices: frequency and core voltage pairs."""

    kind = 'axeos'

    def __init__(self, adapter: BitaxeControlAdapter):
        self.adapter = adapter
        self.asic_limits: dict[str, Any] | None = None

    def prepare(self) -> dict[str, Any]:
        self.asic_limits = self.adapter.get_limits()
        return self.asic_limits

    def read_original(self) -> dict[str, Any]:
        info = self.adapter.get_info()
        freq, volt = info.get('frequency'), info.get('coreVoltage')
        if not freq or not volt:
            raise RuntimeError('device did not report its current frequency and voltage')
        return {'frequency': float(freq), 'voltage': int(float(volt))}

    def default_max_power(self) -> float | None:
        info = self.adapter.get_info()
        return float(info['maxPower']) if info.get('maxPower') else None

    def plan_steps(self) -> list[dict[str, Any]]:
        lim = self.asic_limits
        stock_f = lim['default_frequency'] or lim['frequency_options'][0]
        stock_v = lim['default_voltage'] or lim['voltage_options'][0]
        freqs = [f for f in lim['frequency_options'] if f >= stock_f]
        if not freqs or freqs[0] != stock_f:
            freqs.insert(0, stock_f)
        volts = [v for v in lim['voltage_options'] if v > stock_v]
        volts.insert(0, stock_v)
        steps = []
        for i, f in enumerate(freqs):
            vi = round(i * (len(volts) - 1) / max(1, len(freqs) - 1))
            steps.append({'frequency': f, 'voltage': volts[vi], 'label': f'{f:g} MHz / {volts[vi]:g} mV'})
        return steps

    def settings_of(self, step: dict[str, Any]) -> dict[str, Any]:
        return {'frequency': step['frequency'], 'voltage': step['voltage']}

    def apply(self, settings: dict[str, Any]) -> None:
        self.adapter.set_frequency_voltage(settings['frequency'], int(settings['voltage']))

    def is_applied(self, settings: dict[str, Any]) -> bool:
        info = self.adapter.get_info()
        return (
            abs(float(info.get('frequency') or 0) - float(settings['frequency'])) <= 1
            and abs(float(info.get('coreVoltage') or 0) - float(settings['voltage'])) <= 1
        )

    def restart(self) -> None:
        self.adapter.reboot()

    def answers(self) -> bool:
        try:
            self.adapter.get_info()
            return True
        except Exception:  # noqa: BLE001
            return False

    def read_sample(self) -> dict[str, Any]:
        info = self.adapter.get_info()
        hashrate = float(info.get('hashRate') or 0)
        temp = info.get('temp')
        if temp is None:
            raise RuntimeError('no chip temperature in reply')
        freq = float(info.get('frequency') or 0)
        cores = float(info.get('smallCoreCount') or 0)
        asics = int((self.asic_limits or {}).get('asic_count') or info.get('asicCount') or 1)
        return {
            'hashrate_ghs': hashrate,
            'power_w': float(info.get('power') or 0),
            'temp_c': float(temp),
            'vr_temp_c': float(info['vrTemp']) if info.get('vrTemp') is not None else None,
            'accepted': int(info.get('sharesAccepted') or 0),
            'rejected': int(info.get('sharesRejected') or 0),
            'expected_ghs': freq * cores * asics / 1000.0 if cores else None,
        }


class AvalonDriver:
    """Avalon home miners: work mode only (Low, Mid, High)."""

    kind = 'workmode'
    LABELS = {0: 'Low', 1: 'Mid', 2: 'High'}

    def __init__(self, adapter: AvalonControlAdapter):
        self.adapter = adapter
        from collectors.avalon_collector import AvalonCollector
        self.parser = AvalonCollector('postgresql://unused')

    def prepare(self) -> dict[str, Any]:
        return {}

    def _stats(self) -> Any:
        reply = self.adapter._socket_request('estats')
        if isinstance(reply, dict) and isinstance(reply.get('STATS'), list) and reply['STATS']:
            return reply['STATS'][0]
        return reply

    def _workmode(self) -> int | None:
        import re
        text = self.parser._estats_text(self._stats())
        m = re.search(r'(?<!\w)WORKMODE\[(\d)\]', text)
        return int(m.group(1)) if m else None

    def read_original(self) -> dict[str, Any]:
        mode = self._workmode()
        if mode is None:
            raise RuntimeError('device did not report its current work mode')
        return {'workmode': mode}

    def default_max_power(self) -> float | None:
        return None

    def plan_steps(self) -> list[dict[str, Any]]:
        return [{'workmode': m, 'label': f'{n} work mode'} for m, n in self.LABELS.items()]

    def settings_of(self, step: dict[str, Any]) -> dict[str, Any]:
        return {'workmode': step['workmode']}

    def apply(self, settings: dict[str, Any]) -> None:
        self.adapter.set_workmode(int(settings['workmode']))

    def is_applied(self, settings: dict[str, Any]) -> bool:
        return self._workmode() == int(settings['workmode'])

    def restart(self) -> None:
        raise RuntimeError('restart is not used for work mode changes')

    def answers(self) -> bool:
        try:
            self._stats()
            return True
        except Exception:  # noqa: BLE001
            return False

    def _speed_ghs(self, stats: Any) -> float | None:
        # MHS 5s on home Avalons swings by a factor of three between replies; GHSspd is the chips' own steady figure.
        import re
        m = re.search(r'(?<!\w)GHSspd\[([\d.]+)\]', self.parser._estats_text(stats))
        return float(m.group(1)) if m else None

    def read_sample(self) -> dict[str, Any]:
        summary = self.adapter._socket_request('summary')
        row = (summary.get('SUMMARY') or [{}])[0] if isinstance(summary, dict) else {}
        if not row:
            raise RuntimeError('no summary in reply')
        stats = self._stats()
        temp = self.parser._parse_temperature_from_stats(stats)
        if not temp:
            raise RuntimeError('no temperature in reply')
        return {
            'hashrate_ghs': self._speed_ghs(stats) or self.parser._parse_hashrate_mhs(row.get('MHS 1m', 0)),
            'power_w': self.parser._parse_power_from_stats(stats),
            'temp_c': temp,
            'vr_temp_c': None,
            'accepted': int(row.get('Accepted') or 0),
            'rejected': int(row.get('Rejected') or 0),
            'expected_ghs': None,
        }


def make_driver(make: str, ip: str, port: int | None):
    make_l = (make or '').lower()
    if make_l in ('bitaxe',):
        return BitaxeDriver(BitaxeControlAdapter(ip, port))
    if make_l == 'avalon':
        return AvalonDriver(AvalonControlAdapter(ip, port))
    raise ValueError(f'Auto-tune is not supported for make "{make}"')


class Tuner:
    def __init__(
        self,
        *,
        driver,
        store,
        run_id: int,
        goal: str,
        limits: dict[str, Any],
        timing: dict[str, float],
        cancel: threading.Event,
        sleep: Callable[[float], None] | None = None,
    ):
        self.driver = driver
        self.store = store
        self.run_id = run_id
        self.goal = goal
        self.limits = limits
        self.timing = timing
        self.cancel = cancel
        self._sleep = sleep
        self.steps: list[dict[str, Any]] = []
        self.original: dict[str, Any] = {}
        self._failures = 0

    def _wait(self, seconds: float) -> None:
        if self._sleep:
            self._sleep(seconds)
            if self.cancel.is_set():
                raise Cancelled()
            return
        if self.cancel.wait(max(0.0, seconds)):
            raise Cancelled()

    def _log(self, event: str, severity: str, message: str, payload: dict | None = None) -> None:
        self.store.log_event(self.run_id, event, severity, message, payload or {})

    def run(self) -> None:
        status, error = 'failed', None
        restore_needed = True
        try:
            self.original = self.driver.read_original()
            self.store.update(self.run_id, original=self.original)
            self.driver.prepare()
            plan = self.driver.plan_steps()
            self._log('tune_started', 'info', f'Auto-tune started ({self.goal}), {len(plan)} steps', {
                'goal': self.goal, 'limits': self.limits, 'original': self.original,
            })
            self._climb(plan)
            best = self._best()
            if best is None:
                status = 'aborted'
                error = error or 'No step stayed within the limits'
            else:
                self._set_and_confirm(self.driver.settings_of(best))
                restore_needed = False
                status = 'completed'
                self.store.update(self.run_id, result={'best_index': best['index'], 'applied': 'best'})
        except Cancelled:
            status = 'cancelled'
        except ReadFailure as exc:
            status, error = 'failed', str(exc)
        except Exception as exc:  # noqa: BLE001
            logger.error('Auto-tune run %s failed: %s', self.run_id, exc, exc_info=True)
            status, error = 'failed', str(exc)
        finally:
            restored = None
            if restore_needed and self.original:
                restored = self._restore()
            if status == 'completed':
                msg = f'Auto-tune finished, best step applied'
            else:
                msg = f'Auto-tune {status}' + (f': {error}' if error else '')
                if restored is False:
                    msg += '. Original settings could NOT be restored, check the miner'
                elif restored:
                    msg += '. Original settings restored'
            self.store.update(
                self.run_id, status=status, error=error or '', restored=restored, finished=True,
            )
            self._log(
                'tune_finished', 'info' if status == 'completed' and restored is not False else 'warn',
                msg, {'status': status, 'error': error, 'restored': restored},
            )

    def _climb(self, plan: list[dict[str, Any]]) -> None:
        for index, planned in enumerate(plan):
            step = {**planned, 'index': index, 'status': 'running'}
            self.steps.append(step)
            self.store.update(self.run_id, steps=self.steps)
            try:
                self._run_step(step)
                step['status'] = 'ok'
            except LimitBreach as exc:
                step['status'], step['reason'] = 'limit', exc.reason
            except _StepFailed as exc:
                step['status'], step['reason'] = exc.status, exc.reason
            except (ReadFailure, Cancelled):
                step['status'] = 'interrupted'
                self.store.update(self.run_id, steps=self.steps)
                raise
            self.store.update(self.run_id, steps=self.steps)
            self._log('tune_step', 'info' if step['status'] == 'ok' else 'warn',
                      self._step_message(step), {'step': step})
            if step['status'] != 'ok':
                return

    @staticmethod
    def _step_message(step: dict[str, Any]) -> str:
        if step['status'] == 'ok':
            eff = step.get('efficiency_j_th')
            return (
                f"Step {step['index'] + 1} {step['label']}: {step['hashrate_ghs']:.1f} GH/s, "
                f"{step['power_w']:.1f} W, {step['temp_c']:.1f} °C"
                + (f", {eff:.1f} J/TH" if eff else '')
            )
        return f"Step {step['index'] + 1} {step['label']} stopped ({step['status']}): {step.get('reason')}"

    def _read(self) -> dict[str, Any]:
        try:
            sample = self.driver.read_sample()
            self._failures = 0
            return sample
        except Exception as exc:  # noqa: BLE001
            self._failures += 1
            logger.warning('Auto-tune read failed (%s in a row): %s', self._failures, exc)
            if self._failures >= MAX_CONSECUTIVE_READ_FAILURES:
                raise ReadFailure(f'The miner did not answer {self._failures} times in a row: {exc}') from exc
            return {}

    def _check_limits(self, sample: dict[str, Any]) -> None:
        lim = self.limits
        if sample['temp_c'] >= lim['max_temp_c']:
            raise LimitBreach(f"chip temperature {sample['temp_c']:.1f} °C reached the limit of {lim['max_temp_c']:g} °C")
        vr = sample.get('vr_temp_c')
        if vr is not None and vr >= lim['max_vr_temp_c']:
            raise LimitBreach(f"VR temperature {vr:.1f} °C reached the limit of {lim['max_vr_temp_c']:g} °C")
        mp = lim.get('max_power_w')
        if mp and sample['power_w'] > mp:
            raise LimitBreach(f"power {sample['power_w']:.1f} W is above the limit of {mp:g} W")

    def _set_and_confirm(self, settings: dict[str, Any]) -> None:
        t = self.timing
        self.driver.apply(settings)
        if self._wait_applied(settings, t['apply_timeout_s']):
            return
        if self.driver.kind != 'axeos':
            raise _StepFailed('not_applied', 'the miner did not take the new setting')
        logger.info('Auto-tune: setting not applied in time, restarting the miner')
        self.driver.restart()
        self._wait(min(5.0, t['poll_s']))
        if not self._wait_until(self.driver.answers, t['restart_timeout_s']):
            raise _StepFailed('no_answer', 'the miner did not answer after a restart')
        if not self._wait_applied(settings, t['apply_timeout_s']):
            raise _StepFailed('not_applied', 'the miner did not take the new setting after a restart')

    def _wait_until(self, check: Callable[[], bool], timeout: float) -> bool:
        poll = max(self.timing['poll_s'], 0.0)
        waited = 0.0
        while True:
            if check():
                return True
            if waited >= timeout:
                return False
            self._wait(poll)
            waited += max(poll, 1e-9) if poll else timeout

    def _wait_applied(self, settings: dict[str, Any], timeout: float) -> bool:
        def check() -> bool:
            try:
                return self.driver.is_applied(settings)
            except Exception:  # noqa: BLE001
                return False
        return self._wait_until(check, timeout)

    def _run_step(self, step: dict[str, Any]) -> None:
        t = self.timing
        self._set_and_confirm(self.driver.settings_of(step))
        poll = max(t['poll_s'], 0.0)

        for _ in range(math.ceil(t['settle_s'] / poll) if poll else 0):
            self._wait(poll)
            s = self._read()
            if s:
                self._check_limits(s)

        samples: list[dict[str, Any]] = []
        want = max(1, math.ceil(t['sample_s'] / poll)) if poll else 1
        while len(samples) < want:
            self._wait(poll)
            s = self._read()
            if not s:
                continue
            self._check_limits(s)
            samples.append(s)

        n = len(samples)
        hashrate = sum(s['hashrate_ghs'] for s in samples) / n
        power = sum(s['power_w'] for s in samples) / n
        expected = samples[-1].get('expected_ghs')
        accepted = samples[-1]['accepted'] - samples[0]['accepted']
        rejected = samples[-1]['rejected'] - samples[0]['rejected']
        step.update({
            'samples': n,
            'hashrate_ghs': round(hashrate, 2),
            'power_w': round(power, 2),
            'temp_c': round(max(s['temp_c'] for s in samples), 1),
            'vr_temp_c': max((s['vr_temp_c'] for s in samples if s['vr_temp_c'] is not None), default=None),
            'efficiency_j_th': round(power / (hashrate / 1000.0), 2) if hashrate > 0 and power > 0 else None,
            'expected_ghs': round(expected, 2) if expected else None,
            'shares_accepted': accepted,
            'shares_rejected': rejected,
        })
        if hashrate <= 0 or (expected and hashrate < expected * MIN_HASHRATE_RATIO):
            raise _StepFailed(
                'low_hashrate',
                f"hashrate {hashrate:.1f} GH/s is far below the expected {expected or 0:.1f} GH/s",
            )

    def _best(self) -> dict[str, Any] | None:
        ok = [s for s in self.steps if s['status'] == 'ok']
        if self.goal == 'efficiency':
            ok = [s for s in ok if s.get('efficiency_j_th')] or ok
            return min(ok, key=lambda s: s.get('efficiency_j_th') or float('inf'), default=None)
        return max(ok, key=lambda s: s['hashrate_ghs'], default=None)

    def _restore(self) -> bool:
        """Put the saved settings back. Always tries, retries, and never raises."""
        for attempt in range(3):
            try:
                self.cancel_safe_apply(self.original)
                return True
            except Exception as exc:  # noqa: BLE001
                logger.error('Auto-tune restore attempt %s failed: %s', attempt + 1, exc)
        return False

    def cancel_safe_apply(self, settings: dict[str, Any]) -> None:
        # Restore must not be interrupted by the cancel flag
        saved = self.cancel
        self.cancel = threading.Event()
        try:
            self._set_and_confirm(settings)
        finally:
            self.cancel = saved


class _StepFailed(Exception):
    def __init__(self, status: str, reason: str):
        super().__init__(reason)
        self.status = status
        self.reason = reason


def restore_settings(driver, settings: dict[str, Any], timing: dict[str, float], sleep=None) -> bool:
    """Standalone restore (startup recovery, revert): apply and read back, with retries."""
    class _Null:
        def update(self, *a, **k): ...
        def log_event(self, *a, **k): ...
    tuner = Tuner(
        driver=driver, store=_Null(), run_id=0, goal='hashrate', limits=DEFAULT_LIMITS,
        timing=timing, cancel=threading.Event(), sleep=sleep,
    )
    tuner.original = settings
    return tuner._restore()

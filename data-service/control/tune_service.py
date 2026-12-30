"""Background auto-tune runs: Postgres-backed state, one run per device, restore on startup."""

from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone
from typing import Any, Callable

import psycopg2
from psycopg2.extras import Json, RealDictCursor

from control.capabilities import capabilities_for_make
from control.tuner import (
    DEFAULT_LIMITS, GOALS, Tuner, default_timing, make_driver, restore_settings, save_until_stored,
)

logger = logging.getLogger(__name__)

ACTIVE_STATUSES = ('running', 'restoring')
# Each of these writes a tuned value or restarts the miner; pause stays allowed as the way to stop hashing
BLOCKED_DURING_RUN = ('frequency', 'voltage', 'workmode', 'reboot', 'set_pool')
JSON_FIELDS = ('limits', 'timing', 'original', 'steps', 'result')
UPDATABLE = JSON_FIELDS + ('status', 'error', 'restored')

LIMIT_RANGES = {'max_temp_c': (30.0, 95.0), 'max_vr_temp_c': (30.0, 120.0), 'max_power_w': (1.0, 2000.0)}
TIMING_RANGES = {
    'settle_s': (0.0, 3600.0), 'sample_s': (0.0, 3600.0), 'poll_s': (0.0, 300.0),
    'apply_timeout_s': (0.0, 300.0), 'restart_timeout_s': (0.0, 600.0),
}


class Busy(Exception):
    pass


class NotFound(Exception):
    pass


class PgTuneStore:
    def __init__(self, database_url: str):
        self.database_url = database_url

    def _connect(self):
        return psycopg2.connect(self.database_url)

    def create(self, *, make: str, device_id: str, goal: str, limits: dict, timing: dict) -> int:
        conn = self._connect()
        try:
            cur = conn.cursor()
            cur.execute('SELECT id FROM devices WHERE make = %s AND device_id = %s', (make, device_id))
            row = cur.fetchone()
            cur.execute(
                """
                INSERT INTO tuning_runs (
                    device_id, device_make, device_key, status, goal, limits, timing,
                    original, steps, result, error, started_at, updated_at
                ) VALUES (%s, %s, %s, 'running', %s, %s, %s, '{}', '[]', '{}', '', now(), now())
                RETURNING id
                """,
                (row[0] if row else None, make, device_id, goal, Json(limits), Json(timing)),
            )
            run_id = cur.fetchone()[0]
            conn.commit()
            return run_id
        finally:
            conn.close()

    def update(self, run_id: int, finished: bool = False, **fields: Any) -> None:
        if not run_id:
            return
        sets, args = [], []
        for key, value in fields.items():
            if key not in UPDATABLE:
                raise ValueError(f'unknown field {key}')
            if key == 'error' and value is None:
                value = ''
            sets.append(f'{key} = %s')
            args.append(Json(value) if key in JSON_FIELDS else value)
        sets.append('updated_at = now()')
        if finished:
            sets.append('finished_at = now()')
        conn = self._connect()
        try:
            cur = conn.cursor()
            cur.execute(f'UPDATE tuning_runs SET {", ".join(sets)} WHERE id = %s', (*args, run_id))
            conn.commit()
        finally:
            conn.close()

    def get(self, run_id: int) -> dict | None:
        return self._one('SELECT * FROM tuning_runs WHERE id = %s', (run_id,))

    def latest(self, make: str, device_id: str) -> dict | None:
        return self._one(
            'SELECT * FROM tuning_runs WHERE device_make = %s AND device_key = %s ORDER BY id DESC LIMIT 1',
            (make, device_id),
        )

    def unfinished(self) -> list[dict]:
        conn = self._connect()
        try:
            cur = conn.cursor(cursor_factory=RealDictCursor)
            cur.execute(
                """
                SELECT r.*, d.ip_address, d.port, d.protocol, d.name AS device_name FROM tuning_runs r
                LEFT JOIN devices d ON d.id = r.device_id
                WHERE r.status = ANY(%s) ORDER BY r.id
                """,
                (list(ACTIVE_STATUSES),),
            )
            return [dict(r) for r in cur.fetchall()]
        finally:
            conn.close()

    def _one(self, sql: str, args: tuple) -> dict | None:
        conn = self._connect()
        try:
            cur = conn.cursor(cursor_factory=RealDictCursor)
            cur.execute(sql, args)
            row = cur.fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def log_event(self, run_id: int, event_type: str, severity: str, message: str, payload: dict) -> None:
        """Write one Activity row. Never raises: the audit must not stop a restore."""
        try:
            conn = self._connect()
            try:
                cur = conn.cursor()
                cur.execute(
                    """
                    SELECT t.device_id, t.device_make, t.device_key, COALESCE(d.name, t.device_key)
                    FROM tuning_runs t LEFT JOIN devices d ON d.id = t.device_id WHERE t.id = %s
                    """,
                    (run_id,),
                )
                row = cur.fetchone()
                if not row:
                    return
                pk, make, key, name = row
                now = datetime.now(timezone.utc)
                cur.execute(
                    """
                    INSERT INTO alert_events (
                        event_type, severity, device_id, device_make, device_key, device_name,
                        message, payload, fingerprint, created_at, acknowledged_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        event_type, severity, pk, make, key, name,
                        f'{name}: {message}', Json({**payload, 'run_id': run_id}),
                        f'{event_type}:{make}:{key}:{run_id}'[:191], now, now,
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        except Exception as exc:  # noqa: BLE001
            logger.warning('Could not write auto-tune activity event: %s', exc)


def _clean(values: dict | None, defaults: dict, ranges: dict, what: str) -> dict:
    out = dict(defaults)
    for key, value in (values or {}).items():
        if key not in ranges:
            continue
        if value is None or value == '':
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            raise ValueError(f'{what} {key} must be a number') from None
        lo, hi = ranges[key]
        if not lo <= number <= hi:
            raise ValueError(f'{what} {key} must be between {lo:g} and {hi:g}')
        out[key] = number
    return out


class TuneManager:
    def __init__(
        self,
        store,
        driver_factory: Callable = make_driver,
        sleep: Callable[[float], None] | None = None,
    ):
        self.store = store
        self.driver_factory = driver_factory
        self.sleep = sleep
        self._lock = threading.Lock()
        self._active: dict[tuple[str, str], tuple[threading.Thread, threading.Event]] = {}
        # Miners that a restart recovery or a revert is writing to right now
        self._restoring: set[tuple[str, str]] = set()
        self._recovered = False

    def _is_active(self, key: tuple[str, str]) -> bool:
        entry = self._active.get(key)
        return bool(entry and entry[0].is_alive())

    def busy(self, make: str, device_id: str) -> bool:
        """Whether this process is tuning or restoring the miner right now."""
        return (make, device_id) in self._restoring or self._is_active((make, device_id))

    def _is_stale(self, key: tuple[str, str], run: dict) -> bool:
        """Unfinished in the database, but nothing here will ever finish it."""
        if run['status'] not in ACTIVE_STATUSES or key in self._restoring or self._is_active(key):
            return False
        # Before recovery has read the runs, an unfinished one is still waiting for it
        return self._recovered or key in self._active

    @staticmethod
    def _left_by(driver, run: dict, current: dict) -> bool:
        """Whether the miner still has a setting that this run or the one before it put there."""
        written = [driver.settings_of(step) for step in run.get('steps') or []]
        found = (run.get('result') or {}).get('found')
        if found:
            written.append(found)
        return any(
            all(abs(float(current.get(k) or 0) - float(v)) <= 1 for k, v in settings.items())
            for settings in written
        )

    def manual_change(self, make: str, device_id: str, action: str) -> None:
        """After the user set the miner by hand, what it has now is theirs again."""
        if action not in ('frequency', 'voltage', 'workmode'):
            return
        try:
            latest = self.store.latest(make, device_id)
            if latest and latest.get('restored') is False:
                self.store.update(latest['id'], restored=None)
        except Exception as exc:  # noqa: BLE001 — the setting is already on the miner
            logger.warning('Could not record the manual change on %s %s: %s', make, device_id, exc)

    def start(self, device: dict, goal: str, limits: dict | None, timing: dict | None) -> dict:
        if goal not in GOALS:
            raise ValueError(f'goal must be one of {", ".join(GOALS)}')
        make, device_id = device['make'], device['device_id']
        key = (make, device_id)
        lim = _clean(limits, DEFAULT_LIMITS, LIMIT_RANGES, 'limit')
        tim = _clean(timing, default_timing(), TIMING_RANGES, 'timing')
        driver = self.driver_factory(make, device['ip_address'], device.get('port'))

        with self._lock:
            if self._is_active(key):
                raise Busy('An auto-tune run is already active for this device')
            latest = self.store.latest(make, device_id)
            stale = bool(latest) and self._is_stale(key, latest)
            if key in self._restoring or (latest and latest['status'] in ACTIVE_STATUSES and not stale):
                raise Busy('The previous run is still being restored')
            driver.prepare()
            current = driver.read_original()
            # A tuned setting that is still on the miner is not the user's own
            original = None
            if latest and (latest.get('restored') is False or stale) and latest.get('original') \
                    and self._left_by(driver, latest, current):
                original = latest['original']
            user_power_limit = lim.get('max_power_w') is not None
            if lim.get('max_power_w') is None:
                lim['max_power_w'] = driver.default_max_power()
            run_id = self.store.create(make=make, device_id=device_id, goal=goal, limits=lim, timing=tim)
            if original:
                self.store.update(run_id, original=original, result={'found': current})
            cancel = threading.Event()
            tuner = Tuner(
                driver=driver, store=self.store, run_id=run_id, goal=goal,
                limits=lim, timing=tim, cancel=cancel, sleep=self.sleep, original=original,
                user_power_limit=user_power_limit,
            )
            thread = threading.Thread(target=tuner.run, name=f'tune-{make}-{device_id}', daemon=True)
            self._active[key] = (thread, cancel)
            thread.start()
        return {'run_id': run_id, 'status': 'running'}

    def refusal(self, make: str, device_id: str, action: str) -> str | None:
        """Why a manual control action must wait, or None when it may go ahead."""
        if action not in BLOCKED_DURING_RUN:
            return None
        if (make, device_id) in self._restoring:
            return 'Your settings are being restored on this miner. Wait until that ends, then try again.'
        if not self._is_active((make, device_id)):
            return None
        return 'Auto-tune is running on this miner. Cancel it or wait until it ends, then try again.'

    def join(self, make: str, device_id: str, timeout: float | None = None) -> None:
        entry = self._active.get((make, device_id))
        if entry:
            entry[0].join(timeout)

    def status(self, make: str, device_id: str) -> dict | None:
        run = self.store.latest(make, device_id)
        if not run:
            return None
        if self._is_stale((make, device_id), run):
            run = {**run, 'status': 'failed', 'error': 'The result of this run could not be saved'}
        return _public(run)

    def cancel(self, make: str, device_id: str) -> dict:
        entry = self._active.get((make, device_id))
        if not entry or not entry[0].is_alive():
            raise NotFound('No auto-tune run is active for this device')
        entry[1].set()
        return {'status': 'cancelling'}

    def revert(self, device: dict) -> dict:
        make, device_id = device['make'], device['device_id']
        key = (make, device_id)
        run = self.store.latest(make, device_id)
        if not run or not run.get('original') \
                or (run['status'] in ACTIVE_STATUSES and not self._is_stale(key, run)):
            raise NotFound('There is no finished auto-tune run to revert')
        with self._lock:
            if self.busy(make, device_id):
                raise Busy('An auto-tune run is active for this device')
            self._restoring.add(key)
        try:
            driver = self.driver_factory(make, device['ip_address'], device.get('port'))
            driver.prepare()
            ok = restore_settings(driver, run['original'], run['timing'] or default_timing(), self.sleep)
        finally:
            self._restoring.discard(key)
        self.store.update(run['id'], status='reverted' if ok else run['status'], restored=ok)
        self.store.log_event(
            run['id'], 'tune_reverted', 'info' if ok else 'critical',
            'Original settings restored after auto-tune' if ok else 'Could not restore the original settings',
            {'original': run['original']},
        )
        if not ok:
            raise RuntimeError('Could not restore the original settings; check the miner')
        return {'status': 'reverted'}

    def recover(self, attempts: int = 5, wait_s: float = 60.0) -> None:
        """Restore every run that a restart cut short. Safe to call once at startup."""
        runs = None
        for _ in range(10):
            try:
                runs = self.store.unfinished()
                break
            except Exception as exc:  # noqa: BLE001 — the table may not be migrated yet
                logger.warning('Auto-tune recovery could not read the runs: %s', exc)
                (self.sleep or time.sleep)(wait_s)
        threads = []
        for run in runs or []:
            key = (run['device_make'], run['device_key'])
            self._restoring.add(key)
            threads.append(threading.Thread(
                target=self._recover_run, args=(key, run, attempts, wait_s), name=f'tune-recover-{run["id"]}',
                daemon=True,
            ))
        self._recovered = True
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

    def _recover_run(self, key: tuple[str, str], run: dict, attempts: int, wait_s: float) -> None:
        try:
            try:
                self.store.update(run['id'], status='restoring')
            except Exception as exc:  # noqa: BLE001 — the restore matters more than the label
                logger.warning('Could not mark run %s as restoring: %s', run['id'], exc)
            original = run.get('original') or {}
            if not original:
                save_until_stored(
                    self.store, run['id'], self.sleep, status='interrupted', restored=None,
                    error='Interrupted before any setting was changed',
                )
                return
            if not capabilities_for_make(run['device_make'], run.get('protocol')).get('autotune'):
                save_until_stored(
                    self.store, run['id'], self.sleep, status='interrupted', restored=None,
                    error='The firmware of the miner was changed, so the old settings do not apply',
                )
                return
            ok = False
            for attempt in range(attempts):
                try:
                    driver = self.driver_factory(run['device_make'], run['ip_address'], run.get('port'))
                    driver.prepare()
                    ok = restore_settings(driver, original, run['timing'] or default_timing(), self.sleep)
                except Exception as exc:  # noqa: BLE001
                    logger.warning('Auto-tune recovery attempt %s failed: %s', attempt + 1, exc)
                if ok:
                    break
                (self.sleep or time.sleep)(wait_s)
            # The miner is done with; only the record is left, so the controls open before it is saved
            self._restoring.discard(key)
            save_until_stored(
                self.store, run['id'], self.sleep, status='interrupted', restored=ok,
                error='The data service restarted during the run',
            )
            self.store.log_event(
                run['id'], 'tune_finished', 'info' if ok else 'critical',
                'Auto-tune was interrupted by a restart. '
                + ('Original settings restored' if ok else 'Original settings could NOT be restored, check the miner'),
                {'status': 'interrupted', 'restored': ok},
            )
        except Exception as exc:  # noqa: BLE001 — one run must not stop the others
            logger.error('Auto-tune recovery of run %s failed: %s', run.get('id'), exc, exc_info=True)
        finally:
            self._restoring.discard(key)

    def recover_in_background(self) -> threading.Thread:
        thread = threading.Thread(target=self.recover, name='tune-recover', daemon=True)
        thread.start()
        return thread


def _public(run: dict) -> dict:
    out = {k: run.get(k) for k in (
        'id', 'status', 'goal', 'limits', 'timing', 'original', 'steps', 'result', 'error', 'restored',
    )}
    for k in ('started_at', 'finished_at', 'updated_at'):
        v = run.get(k)
        out[k] = v.isoformat() if hasattr(v, 'isoformat') else v
    out['device_id'] = run.get('device_key')
    out['make'] = run.get('device_make')
    out['active'] = run.get('status') in ACTIVE_STATUSES
    return out

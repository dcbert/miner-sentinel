"""One poll at a time, and what the last one says about the devices."""

import logging
import threading
from datetime import datetime

import psycopg2

logger = logging.getLogger(__name__)


def database_now(database_url):
    """Cycle start on the database clock, which also stamps last_seen_at."""
    try:
        conn = psycopg2.connect(database_url)
        try:
            cursor = conn.cursor()
            cursor.execute("SELECT NOW()")
            return cursor.fetchone()[0]
        finally:
            conn.close()
    except Exception as e:
        logger.error(f"Could not read the database time: {e}")
        return None


def count_answered(database_url, since):
    """(enabled devices, how many of them answered since `since`), or (None, None)."""
    if since is None:
        return None, None
    try:
        conn = psycopg2.connect(database_url)
        try:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT COUNT(*),
                       COUNT(*) FILTER (
                           WHERE last_seen_at >= %s AND COALESCE(TRIM(error_message), '') = ''
                       )
                FROM devices
                WHERE is_active = TRUE AND make IN ('bitaxe', 'avalon', 'nmaxe', 'nerdnos')
                """,
                (since,),
            )
            total, answered = cursor.fetchone()
            return total, answered
        finally:
            conn.close()
    except Exception as e:
        logger.error(f"Could not count the devices that answered: {e}")
        return None, None


def poll_outcome(total, answered, errors):
    if total is None:
        return 'failed' if errors else 'success'
    if total == 0:
        return 'failed' if errors else 'no_devices'
    if answered == 0:
        return 'failed'
    return 'partial' if errors or answered < total else 'success'


def status_label(cycle_ok, total, answered):
    if cycle_ok is None:
        return 'starting'
    if total and answered == 0:
        return 'unhealthy'
    if not cycle_ok:
        return 'degraded'
    return 'no_devices' if total == 0 else 'healthy'


class PollRunner:
    def __init__(self, poll):
        self._poll = poll
        self._lock = threading.Lock()
        self._running = False
        self._queued = False
        self._started = 0
        self._last = None
        self._thread = None

    def run_scheduled(self):
        """Poll in the calling thread, unless a poll is already running."""
        with self._lock:
            if self._running:
                logger.info("A poll is already running, skipping this one")
                return False
            self._running = True
        self._drain()
        return True

    def request(self):
        """
        Poll in the background. Returns (id of the poll to wait for, already_running).
        A running poll may have loaded the devices before the latest change, so one more follows it.
        """
        with self._lock:
            busy = self._running
            poll_id = self._started + 1
            if busy:
                self._queued = True
            else:
                self._running = True
                self._thread = threading.Thread(target=self._drain, daemon=True)
                self._thread.start()
        return poll_id, busy

    def snapshot(self):
        with self._lock:
            return self._running, self._last

    def join(self, timeout=None):
        if self._thread:
            self._thread.join(timeout)

    def _drain(self):
        while True:
            with self._lock:
                self._started += 1
                poll_id = self._started
            try:
                result = self._poll()
            except Exception as e:
                logger.error(f"Poll failed: {e}", exc_info=True)
                result = {'outcome': 'failed', 'error': str(e)[:500]}
            with self._lock:
                self._last = {
                    **result,
                    'id': poll_id,
                    'finished_at': datetime.utcnow().isoformat() + 'Z',
                }
                if not self._queued:
                    self._running = False
                    return
                self._queued = False

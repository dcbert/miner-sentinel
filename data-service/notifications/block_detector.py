"""
Block found and near miss alerts.

A share is compared with the network difficulty, both as plain difficulty
numbers. Baselines live in memory on purpose: the first reading of a device
(new device, service restart) only records where it stands and never alerts.
"""
from __future__ import annotations

import logging
import math
import re
import threading
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

import psycopg2
import requests
from psycopg2.extras import RealDictCursor

from notifications.emitter import _format_difficulty, emit_alert, resolve_open_alerts

logger = logging.getLogger(__name__)

NETWORK_URL = 'https://mempool.space/api/v1/mining/hashrate/3d'
FETCH_REUSE = timedelta(hours=1)
MAX_DIFFICULTY_AGE = timedelta(hours=24)
# Anything lower is a parsing error or a pool difficulty, not a network difficulty
MIN_NETWORK_DIFFICULTY = 1e6
RETRY_FOR = timedelta(hours=24)

_DIFFICULTY_RE = re.compile(r'^\s*(\d+(?:\.\d+)?(?:[eE]\+?\d+)?)\s*([kKMGTPE])?\s*$')
_SUFFIX = {'K': 1e3, 'M': 1e6, 'G': 1e9, 'T': 1e12, 'P': 1e15, 'E': 1e18}


def network_difficulty_value(value: Any) -> Optional[float]:
    """Strict parse: an unknown format is unknown, never a smaller number."""
    match = _DIFFICULTY_RE.match(str(value)) if value is not None else None
    if not match:
        return None
    number = float(match.group(1)) * _SUFFIX.get((match.group(2) or '').upper(), 1.0)
    return number if number >= MIN_NETWORK_DIFFICULTY else None


_fetched: Tuple[Optional[float], Optional[datetime]] = (None, None)


def fetched_difficulty(now: datetime) -> Optional[float]:
    global _fetched
    value, at = _fetched
    if at and now - at < FETCH_REUSE:
        return value
    try:
        response = requests.get(NETWORK_URL, timeout=10)
        response.raise_for_status()
        fresh = network_difficulty_value(response.json().get('currentDifficulty'))
        if fresh:
            _fetched = (fresh, now)
            return fresh
    except Exception as e:
        logger.warning(f"Could not fetch network difficulty: {e}")
    return value if at and now - at <= MAX_DIFFICULTY_AGE else None


def cached_difficulty(database_url: str, now: datetime) -> Optional[float]:
    """Value the web app stored when Analytics last refreshed network data."""
    try:
        conn = psycopg2.connect(database_url)
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT cached_network_difficulty, network_data_updated_at "
                "FROM collector_settings WHERE id = 1"
            )
            row = cursor.fetchone()
        finally:
            conn.close()
    except Exception as e:
        logger.warning(f"Could not read cached network difficulty: {e}")
        return None
    if not row or not row[1]:
        return None
    updated = row[1] if row[1].tzinfo else row[1].replace(tzinfo=timezone.utc)
    if now - updated > MAX_DIFFICULTY_AGE:
        return None
    return network_difficulty_value(int(row[0] or 0))


@dataclass
class _Baseline:
    ip: str
    mac: str
    pending: Optional[float] = None
    uptime: int = 0
    blocks: Optional[int] = None
    best: Optional[float] = None
    session: Optional[float] = None


@dataclass
class Finding:
    event_key: str
    share: Optional[float] = None
    difficulty: Optional[float] = None
    blocks: Optional[int] = None


class BlockTracker:
    def __init__(self):
        self._devices: Dict[Tuple[str, str], _Baseline] = {}
        self._lock = threading.Lock()

    def observe(
        self,
        reading: Dict[str, Any],
        difficulty: Callable[[], Optional[float]],
        near_miss_percent: Optional[float] = None,
    ) -> Optional[Finding]:
        """``difficulty`` is only called when a share record is not judged yet."""
        with self._lock:
            state, record, blocks = self._advance(reading)
            if blocks is not None:
                state.pending = None
                return Finding('block_found', blocks=blocks)
            record = max(record or 0, state.pending or 0) or None

        if record is None:
            return None
        target = difficulty()
        # Kept until a network difficulty is known, or the share would never be judged
        state.pending = None if target else record
        if not target:
            return None
        if record >= target:
            return Finding('block_found', share=record, difficulty=target)
        if near_miss_percent and record >= target * near_miss_percent / 100.0:
            return Finding('near_miss', share=record, difficulty=target)
        return None

    def _advance(self, reading) -> Tuple[_Baseline, Optional[float], Optional[int]]:
        """Move the baselines; return them with the new share record and new block count."""
        key = (reading['make'], reading['device_id'])
        ip = str(reading.get('ip_address') or '')
        mac = str(reading.get('mac_address') or '').lower()
        state = self._devices.get(key)
        # The IP decides only when one of the two sides has no MAC
        same = state is not None and (state.mac == mac if state.mac and mac else state.ip == ip)
        if not same:
            state = self._devices[key] = _Baseline(ip, mac)
        state.ip, state.mac = ip, mac or state.mac

        uptime = int(reading.get('uptime_seconds') or 0)
        rebooted = 0 < uptime < state.uptime
        if rebooted:
            state.blocks = state.session = None
        if uptime > 0:
            state.uptime = uptime

        new_blocks = None
        # A reply without uptime is incomplete, so its zero counter is not a baseline
        if uptime > 0:
            blocks = int(reading.get('blocks_found') or 0)
            if state.blocks is not None and blocks > state.blocks:
                new_blocks = blocks
            state.blocks = blocks if state.blocks is None else max(blocks, state.blocks)

        best = reading.get('best_difficulty')
        session = reading.get('best_session_difficulty')
        if reading['make'] == 'avalon':
            # cgminer "Best Share" restarts with the miner
            best, session = None, best

        records: List[float] = []
        for name, value in (('best', best), ('session', session)):
            if not value or value <= 0:
                continue
            previous = getattr(state, name)
            if previous is not None and value > previous:
                records.append(value)
            setattr(state, name, value if previous is None else max(value, previous))
        return state, (max(records) if records else None), new_blocks


tracker = BlockTracker()


@dataclass
class _Unsent:
    queued_at: datetime
    args: tuple
    message: str
    severity: str


# Block messages that no channel accepted; memory is enough, the in-app event already exists
_unsent: List[_Unsent] = []


class _Recorder:
    """Passes a channel through and notes whether it accepted the message."""

    def __init__(self, channel, results: list):
        self._channel = channel
        self._results = results

    def __getattr__(self, name):
        value = getattr(self._channel, name)
        if not callable(value):
            return value

        def send(*args, **kwargs):
            try:
                accepted = bool(value(*args, **kwargs))
            except Exception as e:
                logger.error(f"Block alert delivery failed: {e}")
                accepted = False
            self._results.append(accepted)
            return accepted

        return send


def _retry_unsent(rules, telegram, discord, push) -> None:
    now = datetime.now(timezone.utc)
    for item in list(_unsent):
        if now - item.queued_at >= RETRY_FOR or not rules.enabled('block_found'):
            _unsent.remove(item)
            continue
        results: list = []
        for channel in (telegram, discord):
            if channel is not None and getattr(channel, 'enabled', False):
                _Recorder(channel, results).send_block_found_alert(*item.args)
        if push is not None and getattr(push, 'enabled', False):
            _Recorder(push, results).deliver(
                title='Block found', message=item.message, severity=item.severity, event_key='block_found',
            )
        if any(results):
            _unsent.remove(item)


def _latest_readings(database_url: str, since: datetime) -> List[Dict[str, Any]]:
    conn = psycopg2.connect(database_url)
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT d.make, d.device_id, d.name, d.ip_address,
                   m.uptime_seconds, m.blocks_found,
                   m.best_difficulty, m.best_session_difficulty,
                   s.mac_address, s.details
            FROM devices d
            JOIN LATERAL (
                SELECT uptime_seconds, blocks_found, best_difficulty, best_session_difficulty
                FROM device_mining_stats
                WHERE device_id = d.id AND recorded_at >= %s
                ORDER BY recorded_at DESC LIMIT 1
            ) m ON TRUE
            LEFT JOIN LATERAL (
                SELECT mac_address, details
                FROM device_system_info
                WHERE device_id = d.id AND recorded_at >= %s
                ORDER BY recorded_at DESC LIMIT 1
            ) s ON TRUE
            WHERE d.is_active = TRUE
            """,
            (since, since),
        )
        return [dict(row) for row in cursor.fetchall()]
    finally:
        conn.close()


def _message(finding: Finding, name: str) -> str:
    if finding.blocks is not None:
        return f'{name} reports a block found ({finding.blocks} in total). Check your pool.'
    share = _format_difficulty(finding.share)
    difficulty = _format_difficulty(finding.difficulty)
    if finding.event_key == 'block_found':
        return (
            f'{name} best share {share} reached the network difficulty {difficulty}: '
            'possible block found. Check your pool.'
        )
    percent = finding.share / finding.difficulty * 100
    return f'{name} near miss: share {share} is {percent:.1f}% of the network difficulty {difficulty}'


def check_block_events(
    *,
    database_url: str,
    since: datetime,
    telegram,
    discord,
    rules,
    preferences: Optional[dict] = None,
    push=None,
) -> None:
    """Run after the collectors; ``since`` limits the check to this cycle's readings."""
    _retry_unsent(rules, telegram, discord, push)
    try:
        readings = _latest_readings(database_url, since)
    except Exception as e:
        logger.error(f"Block check could not read device stats: {e}")
        return

    percent = None
    if rules.enabled('near_miss'):
        percent = float(rules.get('near_miss', 'percent', 10.0))

    for reading in readings:
        try:
            _check_reading(
                reading, percent, database_url=database_url, telegram=telegram,
                discord=discord, rules=rules, preferences=preferences, push=push,
            )
        except Exception as e:
            logger.error(f"Block check failed for {reading.get('device_id')}: {e}", exc_info=True)


def _check_reading(reading, percent, *, database_url, telegram, discord, rules, preferences, push):
    wanted = rules.enabled('block_found') or percent is not None

    def difficulty() -> Optional[float]:
        if not wanted:
            # No rule wants the answer, so the record must not wait for one
            return math.inf
        reported = network_difficulty_value((reading.get('details') or {}).get('network_diff'))
        if reported:
            return reported
        now = datetime.now(timezone.utc)
        return fetched_difficulty(now) or cached_difficulty(database_url, now)

    finding = tracker.observe(reading, difficulty, percent)
    if finding is None or not rules.enabled(finding.event_key):
        return

    make, device_id = reading['make'], reading['device_id']
    name = reading.get('name') or device_id
    message = _message(finding, name)
    if finding.event_key == 'block_found':
        # Each block is its own alert, not an update of an earlier open one
        resolve_open_alerts(database_url, 'block_found', make, device_id)
    results: list = []

    def recorded(channel):
        return _Recorder(channel, results) if channel is not None and getattr(channel, 'enabled', False) else None

    emit_alert(
        database_url=database_url,
        event_key=finding.event_key,
        method_name=f'send_{finding.event_key}_alert',
        telegram=recorded(telegram),
        discord=recorded(discord),
        push=recorded(push),
        rules=rules,
        args=(device_id, name, message),
        device_make=make,
        device_id=device_id,
        device_name=name,
        message=message,
        payload={
            'share_difficulty': finding.share,
            'network_difficulty': finding.difficulty,
            'blocks_found': finding.blocks,
        },
        preferences=preferences,
    )
    if finding.event_key == 'block_found' and results and not any(results):
        _unsent.append(_Unsent(
            datetime.now(timezone.utc), (device_id, name, message), message,
            rules.severity('block_found', 'critical'),
        ))

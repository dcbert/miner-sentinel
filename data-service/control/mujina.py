"""Mujina HTTP control for the Avalon Nano 3S."""

from __future__ import annotations

import logging
import threading
import time
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlsplit

import requests
import urllib3
from collectors.http_host import http_host
from collectors.mujina_collector import MINER_PATH, board_path

from utils.device_errors import connection_error_sentence

logger = logging.getLogger(__name__)

REBOOT_PATH = 'api/v0/reboot'
POOL_PATH = 'api/v0/pool'

PROFILE_LABELS = {
    'quiet': 'Quiet',
    'efficient': 'Efficient',
    'balanced': 'Balanced',
    'max_hash': 'Max hash',
}

FAN_MIN, FAN_MAX = 15, 100
FAN_MIN_WITHOUT_TUNER = 50

REQUEST_TIMEOUT = 5
TOTAL_SECONDS = 20
SLOT_WAIT_SECONDS = 12
SLOT_SECONDS = 8
SLOT_SECONDS_AFTER_RESUME = 10
READ_BACK_INTERVAL = 1.5
READ_BACK_ATTEMPTS = 4

BUSY = 'The miner is still busy with the previous command. Nothing was changed. Try again in a few seconds.'
POOL_SCHEME = 'stratum+tcp'


class _CommandSlot:
    """The firmware keeps one pending command per miner; a second one within seconds replaces it unseen."""

    def __init__(self):
        self.lock = threading.Lock()
        self.free_at = 0.0


_slots: dict[str, _CommandSlot] = {}
_slots_lock = threading.Lock()


def _slot_for(host: str) -> _CommandSlot:
    with _slots_lock:
        return _slots.setdefault(host, _CommandSlot())


def _pool_url(url: str) -> str:
    text = url.strip().removesuffix('/')
    if '://' not in text:
        text = f'{POOL_SCHEME}://{text}'
    scheme, rest = text.split('://', 1)
    if scheme.lower() != POOL_SCHEME:
        raise ValueError(f'This firmware only supports {POOL_SCHEME}:// pools')
    try:
        parts = urlsplit(text)
        # The firmware takes any text after the scheme and then cannot connect to it
        valid = parts.hostname and parts.port and parts.netloc == rest and '@' not in rest
    except ValueError:
        valid = False
    if not valid or any(c.isspace() or not c.isprintable() for c in text):
        raise ValueError('The pool URL needs a host and a valid port, for example pool.example:3333')
    return f'{POOL_SCHEME}://{rest}'


class MujinaControlAdapter:
    """Control surface for one miner; make a new adapter for each action, its time limit starts here."""

    MAKE = 'avalon'

    def __init__(self, ip_address: str, port: int | None = None):
        self.host = http_host(ip_address, port)
        self.deadline = time.monotonic() + TOTAL_SECONDS

    def _request(self, method: str, path: str, body: dict | None = None) -> requests.Response:
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise RuntimeError('The miner answers too slowly. Try again.')
        kwargs: dict[str, Any] = {} if body is None else {'json': body}
        response = requests.request(
            method, f'http://{self.host}/{path}',
            timeout=min(REQUEST_TIMEOUT, remaining), allow_redirects=False, **kwargs,
        )
        status = response.status_code
        if status == 200:
            return response
        if status == 401:
            raise RuntimeError('The miner asks for an API token, which MinerSentinel cannot send.')
        if status in (404, 405, 501):
            raise RuntimeError('This firmware build does not support this control.')
        # A refused pool change could repeat the password in its reply
        text = '' if path == POOL_PATH else ' '.join((response.text or '').split())[:200]
        raise RuntimeError(f'The miner answered with HTTP {status}' + (f': {text}' if text else '.'))

    def _get(self, path: str) -> dict[str, Any]:
        response = self._request('GET', path)
        try:
            data = response.json()
        except ValueError:
            data = None
        if not isinstance(data, dict):
            raise RuntimeError(f'The reply of the miner to {path} could not be read.')
        return data

    def _board(self) -> str:
        boards = self._get(MINER_PATH).get('boards')
        first = boards[0] if isinstance(boards, list) and boards else None
        name = first.get('name') if isinstance(first, dict) else None
        if not name:
            raise RuntimeError('The miner reports no hash board, so it cannot be controlled now.')
        return str(name)

    @contextmanager
    def _slot(self):
        """Wait until the previous command was taken, and keep other writers out meanwhile."""
        slot = _slot_for(self.host)
        give_up_at = time.monotonic() + SLOT_WAIT_SECONDS
        if not slot.lock.acquire(timeout=SLOT_WAIT_SECONDS):
            raise RuntimeError(BUSY)
        try:
            if slot.free_at > give_up_at:
                raise RuntimeError(BUSY)
            wait = slot.free_at - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            yield slot
        finally:
            slot.lock.release()

    def _write_board(self, slot, board, control, body, hold=SLOT_SECONDS) -> None:
        logger.info('Mujina PATCH %s %s body=%s', self.host, control, body)
        try:
            self._request('PATCH', board_path(board, control), body)
        finally:
            # Also after a timeout: the miner may have taken the command
            slot.free_at = time.monotonic() + hold

    def reboot(self) -> dict[str, Any]:
        with self._slot():
            logger.info('Mujina reboot %s', self.host)
            try:
                self._request('POST', REBOOT_PATH)
            except requests.exceptions.ConnectionError as exc:
                # The miner can go down before its reply arrives
                if not (exc.args and isinstance(exc.args[0], urllib3.exceptions.ProtocolError)):
                    raise
        return {'ok': True, 'action': 'reboot'}

    def set_fan(self, *, percent: int | None = None, auto: bool | None = None) -> dict[str, Any]:
        if auto or (percent is None and auto is None):
            value, body = None, {'mode': 'auto'}
        else:
            try:
                value = max(FAN_MIN, min(FAN_MAX, int(percent)))
            except (TypeError, ValueError, OverflowError):
                raise ValueError('A fixed fan speed requires a percent') from None
            body = {'mode': 'manual', 'manual_duty_percent': value}

        board = self._board()
        with self._slot() as slot:
            if value is not None and value < FAN_MIN_WITHOUT_TUNER and not self._tuner_protects(board):
                raise ValueError(
                    f'A fixed fan speed below {FAN_MIN_WITHOUT_TUNER} % needs the tuner of the miner to be on. '
                    'Without it, nothing speeds up the fan when the chips get too hot.'
                )
            self._write_board(slot, board, 'fan', body)
        return {'ok': True, 'action': 'fan', 'params': {'percent': value, 'auto': value is None}}

    def _tuner_protects(self, board: str) -> bool:
        try:
            return self._get(board_path(board, 'tuner')).get('enabled') is True
        except (requests.exceptions.RequestException, RuntimeError) as exc:
            logger.warning('Could not read the tuner of %s: %s', self.host, exc)
            return False

    def pause(self) -> dict[str, Any]:
        return self._set_paused(True)

    def resume(self) -> dict[str, Any]:
        return self._set_paused(False)

    def _set_paused(self, paused: bool) -> dict[str, Any]:
        # Not PATCH api/v0/miner: that only sets a flag and the chips keep hashing
        board = self._board()
        with self._slot() as slot:
            self._write_board(
                slot, board, 'pause', {'paused': paused},
                hold=SLOT_SECONDS if paused else SLOT_SECONDS_AFTER_RESUME,
            )
        return {'ok': True, 'action': 'pause' if paused else 'resume'}

    def set_profile(self, profile: str) -> dict[str, Any]:
        if not isinstance(profile, str) or profile not in PROFILE_LABELS:
            raise ValueError(f'profile must be one of {", ".join(PROFILE_LABELS)}')
        board = self._board()
        with self._slot() as slot:
            # Selecting a profile again would restart the search of the tuner
            if not self._has_profile(board, profile):
                self._write_board(slot, board, 'tuner', {'profile': profile})
                self._confirm_profile(board, profile)
        return {
            'ok': True,
            'action': 'profile',
            'params': {'profile': profile, 'label': PROFILE_LABELS[profile]},
        }

    def _has_profile(self, board: str, profile: str) -> bool:
        tuner = self._get(board_path(board, 'tuner'))
        return tuner.get('enabled') is True and tuner.get('profile') == profile and not tuner.get('target')

    def _confirm_profile(self, board: str, profile: str) -> None:
        for _ in range(READ_BACK_ATTEMPTS):
            if time.monotonic() + READ_BACK_INTERVAL > self.deadline:
                break
            time.sleep(READ_BACK_INTERVAL)
            try:
                if self._has_profile(board, profile):
                    return
            except (requests.exceptions.RequestException, RuntimeError) as exc:
                logger.info('Could not read the profile back from %s: %s', self.host, exc)
        raise RuntimeError(
            f'The miner has not confirmed the profile {PROFILE_LABELS[profile]} yet. Check it again in a minute.'
        )

    def set_pool(
        self, *, stratum_url: str, stratum_user: str, stratum_password: str | None = None,
    ) -> dict[str, Any]:
        url = _pool_url(stratum_url)
        # The firmware stores them unchecked in a file with one setting per line
        if any(c in text for text in (stratum_user, stratum_password or '') for c in '\r\n'):
            raise ValueError('The pool user and password cannot contain line breaks')
        body = {'url': url, 'user': stratum_user}
        if stratum_password is not None:
            body['password'] = stratum_password
        elif not self._is_current_pool(url, stratum_user):
            # Without a password the miner would send the old one to the new pool
            body['password'] = ''
        logger.info('Mujina PATCH %s pool url=%s user=%s', self.host, url, stratum_user)
        self._request('PATCH', POOL_PATH, body)
        return {
            'ok': True,
            'action': 'set_pool',
            'params': {'stratumURL': url, 'stratumUser': stratum_user},
        }

    def _is_current_pool(self, url: str, user: str) -> bool:
        try:
            current = self._get(POOL_PATH)
        except (requests.exceptions.RequestException, RuntimeError) as exc:
            reason = connection_error_sentence(exc, self.host, 80) or exc
            raise RuntimeError(f'Could not read the current pool, nothing was changed: {reason}') from exc
        return (current.get('url'), current.get('user')) == (url, user)

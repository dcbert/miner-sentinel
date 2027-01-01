"""Dispatch control actions to make-specific adapters."""

from __future__ import annotations

import logging
from typing import Any

from collectors.mujina_collector import PROTOCOL_MUJINA

from control.avalon import AvalonControlAdapter
from control.bitaxe import BitaxeControlAdapter
from control.capabilities import capabilities_for_make, event_type_for_action
from control.limits import check_frequency, check_voltage
from control.mujina import MujinaControlAdapter
from utils.device_errors import connection_error_sentence

logger = logging.getLogger(__name__)

VALID_ACTIONS = frozenset({
    'reboot', 'fan', 'frequency', 'voltage', 'pause', 'resume', 'set_pool', 'workmode', 'profile',
})


def execute_control(
    *,
    make: str,
    ip_address: str,
    port: int | None,
    action: str,
    protocol: str | None = None,
    params: dict | None = None,
) -> dict[str, Any]:
    """
    Run a control action against a device.

    Returns a result dict with ok/action/event_type and adapter-specific fields.
    Raises ValueError for unsupported/invalid requests; RuntimeError for device failures.
    """
    make_l = (make or '').lower()
    action_l = (action or '').lower().strip()
    params = params or {}

    if action_l not in VALID_ACTIONS:
        raise ValueError(f'Unknown action: {action}')

    caps = capabilities_for_make(make_l, protocol)
    if not caps.get(action_l):
        raise ValueError(f'Action "{action_l}" is not supported for make "{make_l}"')

    if make_l in ('bitaxe', 'nmaxe'):
        adapter = BitaxeControlAdapter(ip_address, port)
        result = _run_bitaxe(adapter, action_l, params)
    elif protocol == PROTOCOL_MUJINA:
        result = _run_mujina(MujinaControlAdapter(ip_address, port), action_l, params)
    elif make_l == 'avalon':
        adapter = AvalonControlAdapter(ip_address, port)
        result = _run_avalon(adapter, action_l, params)
    else:
        raise ValueError(f'No control adapter for make "{make_l}"')

    result['event_type'] = event_type_for_action(action_l)
    result['make'] = make_l
    result['ip_address'] = ip_address
    return result


def _device_limits(adapter: BitaxeControlAdapter) -> dict[str, Any]:
    # Refuse when the limits cannot be read: an unchecked value is never sent
    try:
        return adapter.get_limits()
    except Exception as exc:  # noqa: BLE001
        reason = connection_error_sentence(exc, adapter.base.removeprefix('http://'), 80) or exc
        raise RuntimeError(f'Could not read the device limits, nothing was changed: {reason}') from exc


def _pool_params(params: dict) -> dict[str, Any]:
    url = params.get('stratum_url') or params.get('stratumURL') or params.get('url')
    user = params.get('stratum_user') or params.get('stratumUser') or params.get('user')
    if not url or not user:
        raise ValueError('set_pool requires stratum_url and stratum_user')
    password = params.get('stratum_password', params.get('stratumPassword', params.get('password')))
    return {
        'stratum_url': str(url),
        'stratum_user': str(user),
        'stratum_password': None if password is None else str(password),
    }


def _run_bitaxe(adapter: BitaxeControlAdapter, action: str, params: dict) -> dict[str, Any]:
    if action == 'reboot':
        return adapter.reboot()
    if action == 'fan':
        return adapter.set_fan(
            percent=params.get('percent', params.get('fanspeed')),
            auto=params.get('auto', params.get('autofan')),
        )
    if action == 'frequency':
        mhz = params.get('mhz', params.get('frequency'))
        if mhz is None:
            raise ValueError('frequency requires mhz')
        mhz_f = float(mhz)
        check_frequency(_device_limits(adapter), mhz_f)
        return adapter.set_frequency(mhz_f)
    if action == 'voltage':
        mv = params.get('millivolts', params.get('coreVoltage', params.get('voltage')))
        if mv is None:
            raise ValueError('voltage requires millivolts')
        # Accept volts if value looks like volts (< 20)
        mv_f = float(mv)
        if mv_f < 20:
            mv_f *= 1000
        check_voltage(_device_limits(adapter), mv_f)
        return adapter.set_voltage(int(mv_f))
    if action == 'pause':
        return adapter.pause()
    if action == 'resume':
        return adapter.resume()
    if action == 'set_pool':
        return adapter.set_pool(**_pool_params(params), restart=bool(params.get('restart', True)))
    raise ValueError(f'Unhandled bitaxe action: {action}')


def _run_mujina(adapter: MujinaControlAdapter, action: str, params: dict) -> dict[str, Any]:
    if action == 'reboot':
        return adapter.reboot()
    if action == 'fan':
        return adapter.set_fan(
            percent=params.get('percent', params.get('fanspeed')),
            auto=params.get('auto', params.get('autofan')),
        )
    if action == 'pause':
        return adapter.pause()
    if action == 'resume':
        return adapter.resume()
    if action == 'set_pool':
        return adapter.set_pool(**_pool_params(params))
    if action == 'profile':
        return adapter.set_profile(params.get('profile'))
    raise ValueError(f'Unhandled mujina action: {action}')


def _run_avalon(adapter: AvalonControlAdapter, action: str, params: dict) -> dict[str, Any]:
    if action == 'reboot':
        return adapter.reboot()
    if action == 'fan':
        return adapter.set_fan(
            percent=params.get('percent', params.get('fanspeed')),
            auto=params.get('auto', params.get('autofan')),
        )
    if action == 'frequency':
        mhz = params.get('mhz', params.get('frequency'))
        if mhz is None:
            raise ValueError('frequency requires mhz')
        return adapter.set_frequency(float(mhz))
    if action == 'voltage':
        mv = params.get('millivolts', params.get('voltage'))
        if mv is None:
            raise ValueError('voltage requires millivolts')
        mv_f = float(mv)
        if mv_f < 20:
            mv_f *= 1000
        return adapter.set_voltage(int(mv_f))
    if action == 'workmode':
        mode = params.get('mode', params.get('workmode'))
        if mode is None:
            raise ValueError('workmode requires mode (0|1|2)')
        # Allow string labels
        if isinstance(mode, str):
            labels = {'low': 0, 'mid': 1, 'medium': 1, 'high': 2}
            mode = labels.get(mode.lower(), mode)
        return adapter.set_workmode(int(mode))
    raise ValueError(f'Unhandled avalon action: {action}')

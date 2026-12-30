"""One-off probe of an address before it is saved as a device."""

from __future__ import annotations

import ipaddress
import logging
from typing import Any

import requests
from collectors.http_host import http_host
from collectors.mujina_collector import PROTOCOL_MUJINA
from collectors.nerdnos_collector import NerdNOSCollector
from utils.device_errors import describe_device_error

from control import discovery

logger = logging.getLogger(__name__)

TIMEOUT = 3
DEFAULT_PORTS = {'bitaxe': 80, 'nmaxe': 80, 'nerdnos': 80, 'avalon': 4028}
# An Avalon answers on one of these, depending on its firmware
AVALON_PORTS = {'cgminer_tcp': 4028, PROTOCOL_MUJINA: 80}


def _parse(body: dict) -> tuple[str, str, int, str | None]:
    make = str(body.get('make') or '').strip().lower()
    if make not in DEFAULT_PORTS:
        raise ValueError(f'make must be one of: {", ".join(DEFAULT_PORTS)}')
    protocol = None
    if make == 'avalon':
        protocol = str(body.get('protocol') or 'cgminer_tcp')
        if protocol not in AVALON_PORTS:
            raise ValueError(f'protocol must be one of: {", ".join(AVALON_PORTS)}')
    try:
        address = ipaddress.IPv4Address(str(body.get('ip_address') or '').strip())
    except ValueError:
        raise ValueError('Enter a valid IPv4 address, for example 192.168.1.100.') from None
    # is_private also covers this host, the cloud metadata address and reserved ranges
    special = (
        address.is_loopback or address.is_link_local or address.is_multicast or address.is_reserved
        or address.packed[0] == 0
    )
    if not address.is_private or special:
        raise ValueError('The connection test only works with private (LAN) addresses.')
    raw_port = body.get('port')
    if raw_port in (None, ''):
        return make, str(address), AVALON_PORTS.get(protocol, DEFAULT_PORTS[make]), protocol
    try:
        port = int(raw_port)
    except (TypeError, ValueError):
        port = 0
    if not 1 <= port <= 65535:
        raise ValueError('port must be a number between 1 and 65535')
    return make, str(address), port, protocol


def _read_nerdnos(host: str) -> dict[str, Any]:
    last_error = None
    for endpoint in NerdNOSCollector.STATUS_ENDPOINTS:
        resp = requests.get(f'http://{host}/{endpoint}', timeout=TIMEOUT, allow_redirects=False)
        try:
            if resp.status_code != 200:
                raise requests.exceptions.HTTPError(response=resp)
            data = resp.json()
        except (requests.exceptions.HTTPError, ValueError) as e:
            last_error = e
            continue
        return {'model': data.get('model') or data.get('hwModel') or 'NerdNOS', 'firmware': data.get('version')}
    raise last_error


def _probe(make: str, ip: str, port: int) -> dict[str, Any]:
    host = http_host(ip, port)
    if make == 'nerdnos':
        return _read_nerdnos(host)
    return discovery.read_axeos(host, timeout=TIMEOUT)


def _probe_avalon(ip: str, port: int, protocol: str) -> tuple[dict[str, Any], int]:
    """
    Find out which firmware answers. When none does, the error of the chosen one counts.

    Mujina goes first: some builds of it also answer like the original firmware on port 4028.
    """
    def read(candidate: str, on_port: int):
        if candidate == PROTOCOL_MUJINA:
            return discovery.read_mujina(http_host(ip, on_port), timeout=TIMEOUT)
        return discovery.read_cgminer(ip, on_port, timeout=TIMEOUT)

    errors = {}
    for candidate in (PROTOCOL_MUJINA, 'cgminer_tcp'):
        on_port = port if candidate == protocol else AVALON_PORTS[candidate]
        try:
            return read(candidate, on_port), on_port
        except discovery.UnsupportedMiner:
            raise
        except Exception as e:  # noqa: BLE001
            logger.info('No %s reply from %s:%s: %s', candidate, ip, on_port, e)
            errors[candidate] = e
    raise errors[protocol]


def check_connection(body: dict) -> tuple[dict[str, Any], int]:
    """Response body and HTTP status. An unreachable miner is a result (200), not a request error."""
    try:
        make, ip, port, protocol = _parse(body)
    except ValueError as e:
        return {'ok': False, 'error': str(e)}, 400
    try:
        if make == 'avalon':
            found, port = _probe_avalon(ip, port, protocol)
            protocol = found['protocol']
        else:
            found = _probe(make, ip, port)
    except discovery.UnsupportedMiner as e:
        return {'ok': False, 'error': str(e)}, 200
    except Exception as e:  # noqa: BLE001
        logger.info('Connection test failed make=%s %s:%s: %s', make, ip, port, e)
        return {'ok': False, 'error': describe_device_error(e, ip, port)}, 200
    return {
        'ok': True,
        'make': make,
        'ip_address': ip,
        'port': port,
        'protocol': protocol,
        'model': found.get('model'),
        'firmware': found.get('firmware'),
    }, 200

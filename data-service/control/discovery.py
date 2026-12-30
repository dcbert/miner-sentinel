"""LAN discovery for AxeOS HTTP and cgminer :4028 miners."""

from __future__ import annotations

import concurrent.futures
import ipaddress
import json
import logging
import socket
from typing import Any

import requests

logger = logging.getLogger(__name__)


def read_axeos(ip: str, timeout: float = 0.8) -> dict[str, Any]:
    resp = requests.get(f'http://{ip}/api/system/info', timeout=timeout, allow_redirects=False)
    if resp.status_code != 200:
        raise requests.exceptions.HTTPError(response=resp)
    data = resp.json()
    hostname = data.get('hostname') or data.get('Hostname') or ip
    identity = data.get('identity') if isinstance(data.get('identity'), dict) else {}
    model = (
        data.get('ASICModel') or data.get('boardVersion') or data.get('deviceModel')
        or identity.get('hwModel') or 'AxeOS'
    )
    return {
        'ip_address': ip,
        'make': 'bitaxe',
        'protocol': 'http_axeos',
        'port': 80,
        'suggested_name': str(hostname)[:100],
        'suggested_device_id': str(hostname).lower().replace(' ', '-')[:64] or ip.replace('.', '-'),
        'model': str(model)[:100] if model else None,
        'firmware': data.get('version') or data.get('axeOSVersion'),
    }


def _probe_axeos(ip: str, timeout: float = 0.8) -> dict[str, Any] | None:
    try:
        return read_axeos(ip, timeout)
    except Exception:  # noqa: BLE001
        return None


def read_cgminer(ip: str, port: int = 4028, timeout: float = 0.8) -> dict[str, Any]:
    sock = None
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(timeout)
        sock.connect((ip, port))
        sock.send(json.dumps({'command': 'version'}).encode('utf-8'))
        raw = b''
        while True:
            try:
                chunk = sock.recv(2048)
                if not chunk:
                    break
                raw += chunk
            except socket.timeout:
                break
        text = raw.decode('utf-8', errors='ignore').replace('\x00', '').strip()
        if not text:
            raise TimeoutError('empty reply')
        parsed = json.loads(text)
        version = (parsed.get('VERSION') or [{}])[0] if isinstance(parsed, dict) else {}
        prod = version.get('PROD') or version.get('MODEL') or 'Avalon'
        return {
            'ip_address': ip,
            'make': 'avalon',
            'protocol': 'cgminer_tcp',
            'port': port,
            'suggested_name': str(prod)[:100],
            'suggested_device_id': str(prod).lower().replace(' ', '-')[:64] or ip.replace('.', '-'),
            'model': str(prod)[:100],
            'firmware': version.get('CGMiner') or version.get('API'),
        }
    finally:
        if sock:
            sock.close()


def _probe_cgminer(ip: str, port: int = 4028, timeout: float = 0.8) -> dict[str, Any] | None:
    try:
        return read_cgminer(ip, port, timeout)
    except Exception:  # noqa: BLE001
        return None


def _hosts_from_cidr(cidr: str, limit: int = 254) -> list[str]:
    net = ipaddress.ip_network(cidr, strict=False)
    hosts = []
    for host in net.hosts():
        hosts.append(str(host))
        if len(hosts) >= limit:
            break
    return hosts


MAX_NETWORKS = 4


def discover_lan(
    *,
    cidr: str | None = None,
    seed_ips: list[str] | None = None,
    max_workers: int = 32,
) -> list[dict[str, Any]]:
    """
    Scan a private CIDR if given, else the /24 of every private seed IP, for AxeOS HTTP and cgminer TCP miners.

    Raises ValueError when there is nothing to scan or the request is outside the limits.
    """
    seeds: list[str] = []
    for ip in seed_ips or []:
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            continue
        if addr.is_private and str(addr) not in seeds:
            seeds.append(str(addr))

    networks: list[str] = []
    if cidr:
        net = ipaddress.ip_network(cidr, strict=False)
        if net.num_addresses > 256:
            raise ValueError(f'Subnet {net} is too large: use a /24 or smaller')
        if not net.is_private:
            raise ValueError(f'Subnet {net} is not a private (LAN) network')
        networks.append(str(net))
        seeds = [ip for ip in seeds if ipaddress.ip_address(ip) in net]
    else:
        for ip in seeds:
            net = str(ipaddress.ip_network(f'{ip}/24', strict=False))
            if net not in networks:
                networks.append(net)
    if not networks:
        raise ValueError('Nothing to scan: add a device first or enter a subnet such as 192.168.0.0/24')
    if len(networks) > MAX_NETWORKS:
        raise ValueError(
            f'Your miners are on {len(networks)} subnets; Discover LAN scans at most {MAX_NETWORKS}. '
            'Enter one subnet to scan it alone.'
        )

    hosts: list[str] = list(seeds)
    for net in networks:
        for h in _hosts_from_cidr(net):
            if h not in hosts:
                hosts.append(h)

    found: list[dict[str, Any]] = []
    seen_ips: set[str] = set()

    def probe(ip: str) -> dict[str, Any] | None:
        hit = _probe_axeos(ip) or _probe_cgminer(ip)
        return hit

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {pool.submit(probe, ip): ip for ip in hosts}
        for fut in concurrent.futures.as_completed(futures):
            try:
                result = fut.result()
            except Exception:  # noqa: BLE001
                continue
            if result and result['ip_address'] not in seen_ips:
                seen_ips.add(result['ip_address'])
                found.append(result)

    found.sort(key=lambda r: tuple(int(p) for p in r['ip_address'].split('.')))
    logger.info('LAN discovery found %s device(s) across %s host(s)', len(found), len(hosts))
    return found

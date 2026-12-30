"""Build the text a user copies into a bug report for one device."""

import json
import logging
import re
import socket
import time
from datetime import datetime, timezone

import psycopg2
import requests
from collectors.http_host import http_host
from collectors.mujina_collector import DETAIL_PATH, MINER_PATH, POOLS_PATH, PROTOCOL_MUJINA, SYSTEM_PATH
from collectors.nerdnos_collector import NerdNOSCollector
from psycopg2.extras import RealDictCursor
from redaction import Redactor

logger = logging.getLogger(__name__)

AVALON_COMMANDS = ('version', 'summary', 'estats', 'pools')
TIMEOUT_SECONDS = 5
VERSION_RE = re.compile(r'v?\d+\.\d+\.\d+(-[a-z0-9.]{1,20})?')
MAX_REPLY_BYTES = 32 * 1024

HTTP_ENDPOINTS = {
    'bitaxe': ('api/system/info',),
    'nmaxe': ('api/system/info',),
    'nerdnos': NerdNOSCollector.STATUS_ENDPOINTS,
}

MUJINA_ENDPOINTS = (MINER_PATH, POOLS_PATH, SYSTEM_PATH, DETAIL_PATH)

SYSTEM_FIELDS = {
    'hostname': 'hostname',
    'mac_address': 'mac',
    'serial_number': 'serial',
    'wifi_ssid': 'ssid',
    'primary_pool_user': 'user',
    'fallback_pool_user': 'user',
    'primary_pool_url': 'url',
    'fallback_pool_url': 'url',
}
SETTINGS_FIELDS = (
    'ckpool_address', 'publicpool_address', 'btcpowlab_address', 'parasite_address',
    'publicpool_url', 'telegram_bot_token', 'telegram_chat_id', 'discord_webhook_url',
    'ntfy_url', 'ntfy_token', 'gotify_url', 'gotify_token', 'webhook_url',
)


def _cgminer_reply(ip, port, command):
    deadline = time.monotonic() + TIMEOUT_SECONDS
    response = b''
    with socket.create_connection((ip, port), timeout=TIMEOUT_SECONDS) as sock:
        sock.sendall(json.dumps({'command': command}).encode('utf-8'))
        while len(response) < MAX_REPLY_BYTES and time.monotonic() < deadline:
            try:
                data = sock.recv(4096)
            except socket.timeout:
                break
            if not data:
                break
            response += data
    return response.decode('utf-8', errors='replace')


def _limited_body(response):
    # One byte at a time: a larger read waits until it is full, so a trickling reply would pass the deadline
    deadline = time.monotonic() + TIMEOUT_SECONDS
    body = bytearray()
    for chunk in response.iter_content(chunk_size=1):
        body += chunk
        if len(body) >= MAX_REPLY_BYTES or time.monotonic() >= deadline:
            break
    return bytes(body[:MAX_REPLY_BYTES]).decode('utf-8', errors='replace')


def read_miner(device):
    """Return (label, reply, error) for each request; reply and error are not yet redacted."""
    make, ip, port = device['make'], device['ip_address'], device.get('port')
    results = []
    mujina = device.get('protocol') == PROTOCOL_MUJINA
    if make == 'avalon' and not mujina:
        for command in AVALON_COMMANDS:
            try:
                results.append((command, _cgminer_reply(ip, int(port or 4028), command), None))
            except OSError as e:
                results.append((command, None, str(e) or type(e).__name__))
                break
    else:
        # Mujina needs every reply; the other lists are alternatives, and the first that answers is enough
        for endpoint in MUJINA_ENDPOINTS if mujina else HTTP_ENDPOINTS.get(make, ()):
            label = f'GET /{endpoint}'
            try:
                with requests.get(
                    f'http://{http_host(ip, port)}/{endpoint}',
                    timeout=TIMEOUT_SECONDS, stream=True, allow_redirects=False,
                ) as response:
                    body = _limited_body(response)
                    ok, status = response.ok, response.status_code
                if ok:
                    results.append((label, body, None))
                    if mujina:
                        continue
                    break
                results.append((label, body, f'HTTP {status}'))
            except requests.exceptions.ConnectionError as e:
                results.append((label, None, str(e)))
                break
            except requests.exceptions.RequestException as e:
                results.append((label, None, str(e)))
    return results


def load_stored(database_url, device):
    """Read what the database knows about the device; raises when it cannot."""
    conn = psycopg2.connect(database_url)
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute('SELECT model FROM devices WHERE id = %s', (device['id'],))
        model = (cursor.fetchone() or {}).get('model')
        cursor.execute(
            'SELECT * FROM device_system_info WHERE device_id = %s ORDER BY recorded_at DESC LIMIT 1',
            (device['id'],),
        )
        system = dict(cursor.fetchone() or {})
        cursor.execute(
            'SELECT pool_url, pool_user FROM device_mining_stats WHERE device_id = %s '
            'ORDER BY recorded_at DESC LIMIT 1',
            (device['id'],),
        )
        mining = dict(cursor.fetchone() or {})
        cursor.close()
        return {'model': model, 'system': system, 'mining': mining}
    finally:
        conn.close()


def build_report(device, stored, health, settings, app_version=None):
    redactor = Redactor()
    system = stored.get('system') or {}
    mining = stored.get('mining') or {}

    redactor.remember_field('ip', device.get('ip_address'))
    for column, key in SYSTEM_FIELDS.items():
        redactor.remember_field(key, system.get(column))
    redactor.remember_field('user', mining.get('pool_user'))
    redactor.remember_field('url', mining.get('pool_url'))
    for field in SETTINGS_FIELDS:
        value = settings.get(field)
        if field.endswith('address'):
            redactor.remember_field('user', value)
        elif field.endswith('url'):
            redactor.remember_field('url', value)
        else:
            redactor.remember_field('token', value)

    replies = read_miner(device)
    device_error = device.get('error_message')
    service_error = health.get('last_error')
    model = stored.get('model') or system.get('model_reported')
    firmware = system.get('firmware_version')

    for text in [r for _, *pair in replies for r in pair] + [device_error, service_error]:
        redactor.learn(text)

    def clean(value, missing='unknown'):
        return redactor.redact(str(value)) if value else missing

    last_seen = device.get('last_seen_at')
    lines = [
        'MinerSentinel diagnostics',
        f'App version: {app_version if VERSION_RE.fullmatch(app_version or "") else "unknown"}',
        f'Generated: {datetime.now(timezone.utc).isoformat(timespec="seconds")}',
        f'Make: {device["make"]}',
        f'Model: {clean(model)}',
        f'Firmware: {clean(firmware)}',
        f'Last seen: {last_seen.isoformat() if last_seen else "never"}',
        '',
        'Collector errors',
        f'Device: {clean(device_error, "none")}',
        f'Service: {clean(service_error, "none")}',
    ]
    if not replies:
        lines += ['', 'Miner reply: MinerSentinel does not read this make.']
    for label, reply, error in replies:
        lines += ['', f'Miner reply: {label}']
        if error:
            lines.append(f'Error: {redactor.redact(error)}')
        if reply is not None:
            lines.append(redactor.redact(reply) or '(empty)')
    return '```text\n' + '\n'.join(lines) + '\n```'


def device_diagnostics(database_url, device, health, settings, app_version=None):
    try:
        stored = load_stored(database_url, device)
    except Exception as e:
        logger.warning('Diagnostics without stored data for device %s: %s', device.get('id'), e)
        stored = {}
    return build_report(device, stored, health, settings or {}, app_version)

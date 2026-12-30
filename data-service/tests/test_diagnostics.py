"""Diagnostics text: private values never reach the reply."""
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

import pytest
import requests

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import diagnostics
from redaction import Redactor

FIXTURES = Path(__file__).parent / 'fixtures' / 'avalon'

BECH32 = 'bc1qmadeupmadeupmadeupmadeupmadeup00'
LEGACY = '1MadeUpAddressAbcDefGhJkMnPqRs2345'
SEGWIT_P2SH = '3MadeUpAddressAbcDefGhJkMnPqRs2345'


def redact(text):
    redactor = Redactor()
    redactor.learn(text)
    return redactor.redact(text)


def assert_gone(out, *values):
    for value in values:
        assert value.lower() not in out.lower(), f'{value} leaked in: {out}'


@pytest.mark.parametrize('address', [BECH32, BECH32.upper(), LEGACY, SEGWIT_P2SH])
def test_wallet_and_worker_in_free_text(address):
    out = redact(f'pool refused {address}.garagerig today')
    assert_gone(out, address, 'garagerig')
    assert out == 'pool refused {redacted-wallet}.{redacted-worker} today'


def test_axeos_json_keys():
    raw = json.dumps({
        'hashRate': 500.5, 'ASICModel': 'BM1368', 'version': 'v2.4.1', 'ssid': 'Casa Rossi',
        'wifiPass': 'hunter2secret', 'hostname': 'attic-rig', 'macAddr': 'AA:BB:CC:DD:EE:01',
        'serialNumber': 'SN-99887766', 'ipv4': '192.168.77.4', 'ipv6': 'fe80::1a2b:3c4d:5e6f:7081%2',
        'stratumURL': 'myhome.example.net', 'stratumUser': f'{BECH32}.attic', 'stratumPassword': 'x',
        'fallbackStratumURL': 'eusolo.ckpool.org', 'fallbackStratumUser': 'johnsmith.backup',
        'wifiRSSI': -48, 'apiToken': 'tok_abcdef123456', 'stratumCert': 'CERTDATA',
    })
    out = redact(raw)
    assert_gone(
        out, 'Casa Rossi', 'hunter2secret', 'attic', 'AA:BB:CC:DD:EE:01', 'SN-99887766', '192.168.77.4',
        'fe80::', 'myhome', BECH32, 'johnsmith', 'backup', 'tok_abcdef123456', 'CERTDATA',
    )
    data = json.loads(out)
    assert data['hashRate'] == 500.5
    assert data['ASICModel'] == 'BM1368'
    assert data['version'] == 'v2.4.1'
    assert data['wifiRSSI'] == -48
    assert data['stratumPassword'] == '{redacted-password}'
    assert data['fallbackStratumURL'] == 'eusolo.ckpool.org'
    assert data['stratumUser'] == '{redacted-wallet}.{redacted-worker}'


def test_nmaxe_and_nerdnos_nested_json():
    raw = json.dumps({
        'identity': {'hostName': 'kitchen-nmaxe', 'ssid': 'Net5G', 'displayName': 'Anna desk',
                     'fwVersion': 'v3.0.12', 'hwModel': 'NMAxeGamma'},
        'stratum': {'url': 'stratum+tcp://user1:pw9999@10.0.0.5:3333', 'user': 'workerbob', 'pwd': 'secretpw'},
        'pool': {'host': 'umbrel.local', 'port': 2018, 'user': f'{LEGACY}.nerd'},
        'network': {'ip': '10.1.2.3', 'gateway': '10.1.2.1', 'mac': '0a1b2c3d4e5f'},
    })
    out = redact(raw)
    assert_gone(
        out, 'kitchen', 'Net5G', 'Anna', 'user1', 'pw9999', '10.0.0.5', 'workerbob', 'secretpw',
        'umbrel', LEGACY, '10.1.2.', '0a1b2c3d4e5f',
    )
    data = json.loads(out)
    assert data['identity']['hwModel'] == 'NMAxeGamma'
    assert data['stratum']['url'] == 'stratum+tcp://{redacted-host}:3333'
    assert data['pool']['port'] == 2018


@pytest.mark.parametrize('name', sorted(p.name for p in FIXTURES.glob('*.raw')))
def test_avalon_fixtures_keep_readings_and_lose_private_values(name):
    raw = (FIXTURES / name).read_text()
    out = redact(raw)
    assert_gone(
        out, 'bc1qexample', 'avalonaging1', '4321,', '10.100.106.101', 'DNA[0000', 'DNA[xxxx',
        '"MAC":"000000000000"', '"MAC":"xxxx"', '"DNA":"0',
    )
    for reading in ('MHS av', 'GHSavg', 'Nano3s', 'TMax', 'CGMiner'):
        if reading in raw:
            assert reading in out


def test_avalon_text_reply_with_made_up_values():
    raw = (
        "STATUS=S,Msg=CGMiner stats|STATS=0,MM ID0=Ver[Q-1] DNA[0201aabbccdd] MAC[b4e2f0aa1122] "
        "SSID[My Home [5G]] IP[192.168.9.9] LEDUser[0-73] TMax[73]|"
        f"POOL=0,URL=stratum+tcp://rig.duckdns.org:3333,User={BECH32}.q1,Password=abc123,"
        "Stratum URL=rig.duckdns.org\x00"
    )
    out = redact(raw)
    assert_gone(out, '0201aabbccdd', 'b4e2f0aa1122', 'My Home', '5G', '192.168.9.9', 'duckdns', BECH32, 'abc123')
    assert 'TMax[73]' in out
    assert 'LEDUser[0-73]' in out


def test_cut_off_json_reply():
    raw = '{"POOLS":[{"User":"someaccount","Password":"pw12345","SSID":"HalfNet'
    assert_gone(redact(raw), 'someaccount', 'pw12345', 'HalfNet')


def test_error_text():
    raw = (
        "HTTPConnectionPool(host='miner-shed', port=80): Max retries for url: http://miner-shed/api/system/info "
        "from 2001:db8::42 and 172.16.4.4 (b4:e2:f0:aa:11:22) at 12:30:45, see https://discord.com/api/webhooks/1/abc "
        "Failed to resolve 'nas.fritz.box' Authorization: Bearer abcdefgh12345678 password=topsecret"
    )
    out = redact(raw)
    assert_gone(
        out, 'miner-shed', '2001:db8', '172.16.4.4', 'b4:e2', 'webhooks/1', 'nas.fritz',
        'abcdefgh12345678', 'topsecret',
    )
    assert '12:30:45' in out
    assert 'port=80' in out


def test_value_learned_from_a_reply_is_removed_from_error_text():
    redactor = Redactor()
    redactor.learn('{"ssid": "BlueHouse", "stratumUser": "marco.shed"}')
    out = redactor.redact('join BlueHouse failed for marco on shed')
    assert_gone(out, 'BlueHouse', 'marco', 'shed')


DEVICE = {
    'id': 1, 'make': 'bitaxe', 'ip_address': '192.168.50.7', 'port': 80, 'last_seen_at': None,
    'error_message': 'connect to 192.168.50.7 (workshop-axe) failed for carla',
}
STORED = {
    'model': 'Gamma 601',
    'system': {'hostname': 'workshop-axe', 'firmware_version': 'v2.4.1', 'primary_pool_user': 'carla.one'},
}


def test_unreachable_miner_still_gives_the_rest():
    error = requests.exceptions.ConnectionError("HTTPConnectionPool(host='192.168.50.7', port=80)")
    with patch('diagnostics.requests.get', side_effect=error):
        out = diagnostics.build_report(DEVICE, STORED, {'last_error': f'bad {BECH32}'}, {}, 'v9.9.9')
    assert_gone(out, '192.168.50.7', 'workshop-axe', 'carla', BECH32)
    for part in ('App version: v9.9.9', 'Make: bitaxe', 'Model: Gamma 601', 'Firmware: v2.4.1',
                 'Device: connect to', 'Service: bad {redacted-wallet}', 'Error: HTTPConnectionPool'):
        assert part in out


def test_database_failure_still_gives_the_reply():
    reply = MagicMock(ok=True)
    reply.__enter__.return_value = reply
    reply.iter_content.return_value = [b'{"ssid": "BlueHouse", "temp": 61}']
    with patch('diagnostics.load_stored', side_effect=RuntimeError('db down')), \
            patch('diagnostics.requests.get', return_value=reply):
        out = diagnostics.device_diagnostics('postgresql://x', DEVICE, {}, None)
    assert 'App version: unknown' in out
    assert '"temp": 61' in out
    assert_gone(out, 'BlueHouse')


def test_avalon_reply_is_read_over_tcp_and_redacted():
    replies = {c: (FIXTURES / f'nano3s_{c}.raw').read_bytes() for c in ('version', 'summary', 'estats', 'pools')}

    def connect(address, timeout):
        assert address == ('192.168.50.8', 4028)
        sock = Mock()
        sock.__enter__ = Mock(return_value=sock)
        sock.__exit__ = Mock(return_value=False)
        sock.sendall.side_effect = lambda data: setattr(
            sock, 'recv', Mock(side_effect=[replies[json.loads(data)['command']], b'']))
        return sock

    device = {**DEVICE, 'make': 'avalon', 'ip_address': '192.168.50.8', 'port': None, 'error_message': ''}
    with patch('diagnostics.socket.create_connection', side_effect=connect):
        out = diagnostics.build_report(device, {}, {}, {})
    assert_gone(out, 'bc1qexample', '192.168.50.8')
    for command in replies:
        assert f'Miner reply: {command}' in out
    assert 'parasite.wtf' in out
    assert 'MPO[133]' in out


def test_endpoint(monkeypatch):
    import app

    monkeypatch.setattr(app, '_lookup_device', lambda make, device_id: DEVICE if device_id == 'a' else None)
    monkeypatch.setattr(app, 'device_diagnostics', lambda *args: 'report')
    client = app.app.test_client()
    assert client.get('/diagnostics?make=bitaxe&device_id=a').get_json() == {'ok': True, 'text': 'report'}
    assert client.get('/diagnostics?make=bitaxe&device_id=b').status_code == 404


@pytest.mark.parametrize('text,private', [
    ("auth failed, ssid: 'Casa Bella' rejected", ['Casa', 'Bella']),
    ('join failed SSID: Casa Bella, retrying', ['Casa', 'Bella']),
    ('rejected wifiPass: hunter22', ['hunter22']),
    ('password authentication failed for user "carlo"', ['carlo']),
    ('worker: rigowner99 not authorised', ['rigowner99']),
])
def test_named_values_in_error_text(text, private):
    assert_gone(redact(text), *private)

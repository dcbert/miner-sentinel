from unittest.mock import MagicMock, patch

import pytest
import requests
from app import app
from control import connection_test, discovery


def reply(body, status=200):
    resp = MagicMock(status_code=status)
    resp.json.return_value = body
    if status >= 400:
        resp.raise_for_status.side_effect = requests.exceptions.HTTPError(response=resp)
    return resp


def post(body):
    return app.test_client().post('/test-connection', json=body)


def test_axeos_found():
    with patch.object(discovery.requests, 'get', return_value=reply({'ASICModel': 'BM1370'})) as get:
        data = post({'make': 'bitaxe', 'ip_address': '192.168.1.50'}).get_json()
    assert data['ok'] is True
    assert data['model'] == 'BM1370'
    assert data['make'] == 'bitaxe'
    assert get.call_args.args[0] == 'http://192.168.1.50/api/system/info'


def test_custom_port_is_used():
    with patch.object(discovery.requests, 'get', return_value=reply({})) as get:
        post({'make': 'bitaxe', 'ip_address': '192.168.1.50', 'port': 8080})
    assert get.call_args.args[0] == 'http://192.168.1.50:8080/api/system/info'


def test_nmaxe_model_from_nested_reply():
    with patch.object(discovery.requests, 'get', return_value=reply({'identity': {'hwModel': 'NMAxeGamma'}})):
        data = post({'make': 'nmaxe', 'ip_address': '192.168.1.50'}).get_json()
    assert (data['make'], data['model']) == ('nmaxe', 'NMAxeGamma')


def test_unreachable_gives_a_sentence():
    with patch.object(discovery.requests, 'get', side_effect=requests.exceptions.ConnectTimeout('raw <object at 0x1>')):
        response = post({'make': 'bitaxe', 'ip_address': '10.255.255.1'})
    assert response.status_code == 200
    assert response.get_json() == {
        'ok': False,
        'error': 'No answer from 10.255.255.1 on port 80. Check the IP and that the miner is on.',
    }


def test_avalon_refused():
    sock = MagicMock()
    sock.connect.side_effect = ConnectionRefusedError(111, 'Connection refused')
    no_web = patch.object(discovery.requests, 'get', side_effect=requests.exceptions.ConnectionError('refused'))
    with patch.object(discovery.socket, 'socket', return_value=sock), no_web:
        data = post({'make': 'avalon', 'ip_address': '192.168.1.60'}).get_json()
    assert data['error'].startswith('192.168.1.60 refused the connection on port 4028.')
    sock.close.assert_called_once()


def test_avalon_found():
    sock = MagicMock()
    sock.recv.side_effect = [b'{"VERSION":[{"PROD":"AvalonNano3s"}]}\x00', b'']
    with patch.object(discovery.socket, 'socket', return_value=sock):
        data = post({'make': 'avalon', 'ip_address': '192.168.1.60'}).get_json()
    assert (data['ok'], data['model'], data['port']) == (True, 'AvalonNano3s', 4028)


def test_nerdnos_tries_the_next_status_path():
    def get(url, **kwargs):
        if url.endswith('/api/status'):
            return reply({}, status=404)
        return reply({'model': 'NerdNOS S'})

    with patch.object(connection_test.requests, 'get', side_effect=get):
        data = post({'make': 'nerdnos', 'ip_address': '192.168.1.70'}).get_json()
    assert (data['ok'], data['model']) == (True, 'NerdNOS S')


@pytest.mark.parametrize('body', [
    {'make': 'bitaxe'},
    {'make': 'bitaxe', 'ip_address': 'miner.local'},
    {'make': 'bitaxe', 'ip_address': '8.8.8.8'},
    {'make': 'bitaxe', 'ip_address': '192.168.1.50', 'port': 70000},
    {'make': 'bitaxe', 'ip_address': '192.168.1.50', 'port': 'abc'},
    {'make': 'antminer', 'ip_address': '192.168.1.50'},
])
def test_invalid_input_is_rejected_without_a_probe(body):
    with patch.object(discovery.requests, 'get') as get:
        response = post(body)
    assert response.status_code == 400
    assert response.get_json()['ok'] is False
    get.assert_not_called()

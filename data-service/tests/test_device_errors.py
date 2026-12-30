import json
from unittest.mock import MagicMock, patch

import psycopg2
import pytest
import requests
from collectors.avalon_collector import AvalonCollector
from collectors.bitaxe_collector import BitAxeCollector
from collectors.nerdnos_collector import NerdNOSCollector
from collectors.nmaxe_collector import NMAxeCollector
from utils.device_errors import connection_error_sentence, describe_device_error

NO_ANSWER = 'No answer from 192.168.1.50 on port 80. Check the IP and that the miner is on.'


@pytest.mark.parametrize('error', [
    requests.exceptions.ConnectTimeout("HTTPConnectionPool(host='192.168.1.50', port=80): Max retries exceeded"),
    requests.exceptions.ConnectionError('Max retries exceeded ... No route to host'),
    TimeoutError('timed out'),
    OSError(113, 'No route to host'),
])
def test_unreachable(error):
    assert describe_device_error(error, '192.168.1.50', 80) == NO_ANSWER


def test_port_is_read_from_the_address():
    message = describe_device_error(TimeoutError(), '192.168.1.50:8080', 80)
    assert 'on port 8080.' in message


@pytest.mark.parametrize('error', [
    ConnectionRefusedError(111, 'Connection refused'),
    requests.exceptions.ConnectionError('NewConnectionError: [Errno 111] Connection refused'),
])
def test_refused(error):
    assert describe_device_error(error, '192.168.1.50', 4028).startswith(
        '192.168.1.50 refused the connection on port 4028.'
    )


def test_http_error_names_the_status():
    error = requests.exceptions.HTTPError(response=MagicMock(status_code=404))
    assert 'HTTP error 404' in describe_device_error(error, '192.168.1.50', 80)


def test_unreadable_reply():
    error = json.JSONDecodeError('Expecting value', '<html>', 0)
    assert 'could not be read' in describe_device_error(error, '192.168.1.50', 80)


@pytest.mark.parametrize('error', [KeyError('hashRate'), psycopg2.OperationalError('server closed'), Exception()])
def test_other_errors_never_show_raw_text(error):
    message = describe_device_error(error, '192.168.1.50', 80)
    assert '192.168.1.50' in message
    assert 'hashRate' not in message and 'server closed' not in message


def test_non_connection_errors_have_no_connection_sentence():
    assert connection_error_sentence(RuntimeError('pause not supported'), '192.168.1.50') is None


def test_without_address():
    assert describe_device_error(TimeoutError()) == 'No answer from the miner. Check the IP and that the miner is on.'


@pytest.mark.parametrize('cls, method', [
    (BitAxeCollector, '_api_request'),
    (NMAxeCollector, '_api_request'),
    (NerdNOSCollector, 'fetch_status'),
    (AvalonCollector, '_socket_request'),
])
def test_collectors_store_the_sentence(cls, method):
    collector = cls('postgresql://unused')
    with patch.object(collector, method, side_effect=TimeoutError('timed out')), \
            patch.object(collector, 'update_device_status') as update:
        collector.collect_device_data('miner-1', '192.168.1.50')
    message = update.call_args.args[3]
    assert message.startswith('No answer from 192.168.1.50 on port ')

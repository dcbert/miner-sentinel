from unittest.mock import MagicMock, patch

import pytest

from collectors.avalon_collector import AvalonCollector
from collectors.bitaxe_collector import BitAxeCollector
from collectors.http_host import http_host
from collectors.nerdnos_collector import NerdNOSCollector
from collectors.nmaxe_collector import NMAxeCollector


@pytest.mark.parametrize('port, expected', [
    (None, '10.0.0.5'),
    (0, '10.0.0.5'),
    (80, '10.0.0.5'),
    (8080, '10.0.0.5:8080'),
    ('8080', '10.0.0.5:8080'),
])
def test_http_host(port, expected):
    assert http_host('10.0.0.5', port) == expected


@pytest.mark.parametrize('collector_cls', [BitAxeCollector, NMAxeCollector, NerdNOSCollector])
def test_http_collectors_use_device_port(collector_cls):
    collector = collector_cls('postgresql://unused')
    collector.devices = [
        {'device_id': 'a', 'device_name': 'A', 'ip_address': '10.0.0.5', 'port': 8080},
        {'device_id': 'b', 'device_name': 'B', 'ip_address': '10.0.0.6', 'port': None},
    ]
    with patch.object(collector, 'collect_device_data') as collect:
        collector.collect_all_devices()
    assert [c.args[1] for c in collect.call_args_list] == ['10.0.0.5:8080', '10.0.0.6']


@pytest.mark.parametrize('collector_cls', [BitAxeCollector, NMAxeCollector])
def test_axeos_restart_url_keeps_port(collector_cls):
    collector = collector_cls('postgresql://unused')
    with patch('requests.post') as post, patch.object(collector, '_notify'):
        post.return_value.raise_for_status = lambda: None
        collector.restart_device('10.0.0.5:8080', 'a', 'A')
    assert post.call_args.args[0] == 'http://10.0.0.5:8080/api/system/restart'


def test_avalon_restart_uses_device_port():
    collector = AvalonCollector('postgresql://unused')
    sock = MagicMock()
    sock.recv.side_effect = [b'{"STATUS":[{"STATUS":"S"}]}', b'']
    with patch('socket.socket', return_value=sock), patch.object(collector, '_notify'):
        collector.restart_device('10.0.0.5', 'a', 'A', port=14028)
    sock.connect.assert_called_once_with(('10.0.0.5', 14028))

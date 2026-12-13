from unittest.mock import patch

import pytest

from control import discovery


def scanned_hosts(**kwargs):
    probed = []

    def fake_probe(ip, *args, **kw):
        probed.append(ip)
        return None

    with patch.object(discovery, '_probe_axeos', side_effect=fake_probe), \
            patch.object(discovery, '_probe_cgminer', return_value=None):
        discovery.discover_lan(**kwargs)
    return probed


def test_scans_every_registered_subnet():
    hosts = scanned_hosts(seed_ips=['10.0.0.5', '192.168.0.20'])
    assert '10.0.0.200' in hosts
    assert '192.168.0.200' in hosts
    assert not any(h.startswith('192.168.1.') for h in hosts)


def test_scans_user_subnet_without_devices():
    hosts = scanned_hosts(cidr='172.16.4.0/24', seed_ips=[])
    assert len(hosts) == 254
    assert all(h.startswith('172.16.4.') for h in hosts)


def test_nothing_to_scan_is_an_error():
    with pytest.raises(ValueError, match='Nothing to scan'):
        scanned_hosts(seed_ips=[])


def test_subnet_larger_than_24_is_rejected():
    with pytest.raises(ValueError, match='too large'):
        scanned_hosts(cidr='10.0.0.0/16')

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


def test_public_seed_is_never_scanned():
    with pytest.raises(ValueError, match='Nothing to scan'):
        scanned_hosts(seed_ips=['8.8.8.8'])


def test_public_subnet_is_rejected():
    with pytest.raises(ValueError, match='not a private'):
        scanned_hosts(cidr='8.8.8.0/24')


def test_more_than_max_networks_is_rejected():
    seeds = [f'10.0.{n}.5' for n in range(discovery.MAX_NETWORKS + 1)]
    with pytest.raises(ValueError, match='at most'):
        scanned_hosts(seed_ips=seeds)


def test_typed_subnet_is_scanned_alone():
    hosts = scanned_hosts(cidr='192.168.50.0/24', seed_ips=['10.0.0.5', '10.0.1.5'])
    assert all(h.startswith('192.168.50.') for h in hosts)

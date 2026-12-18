import json

from collectors.avalon_collector import AvalonCollector
from collectors.bitaxe_collector import BitAxeCollector


def test_bitaxe_details_carry_device_model():
    collector = BitAxeCollector('postgresql://unused')
    snap = collector.normalize_system_info(
        {'deviceModel': 'NerdQAxe++', 'version': 'v1.1.3', 'hostname': 'NerdQAxe++'}, 'nerd-1'
    )
    assert snap.system.details['device_model'] == 'NerdQAxe++'
    assert snap.system.firmware_version == 'v1.1.3'


def test_avalon_details_carry_lversion():
    collector = AvalonCollector('postgresql://unused')
    version_info = {'CGMiner': '4.11.1', 'LVERSION': '25021401_56abae7', 'MODEL': 'Nano3s'}
    snap = collector.normalize_responses('av-1', '192.0.2.1', 'av', version_info, {}, {}, {})
    assert snap.system.details['lversion'] == '25021401_56abae7'

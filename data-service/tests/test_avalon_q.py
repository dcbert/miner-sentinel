"""Avalon Q (GH-35) and Nano 3S parsing through the collector's socket path.

Fixtures in fixtures/avalon/:
- nano3s_*.raw: live replies from a Nano 3S (wallet, MAC and DNA replaced).
  nano3s_expected.json is what origin/main produced from them, so the Nano
  output must not change.
- avalon_q_*.raw: built from Canaan's Avalon Q API docs, which show only the
  plain-text replies. The JSON shape is a reconstruction; avalon_q_estats_text.raw
  is the docs reply verbatim. Its DNA, MAC, pool user and password are Canaan's
  published sample values.
- avalon_q_real_*.raw: real estats and version replies from an Avalon Q running
  firmware 25052801_14a19a2 in Eco mode, posted by a user on GH-35 (MAC and DNA
  masked by the user). The summary and pools replies reuse the avalon_q_* files.
"""

import json
import sys
from dataclasses import asdict
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import collectors.avalon_collector as avalon_module
from collectors.avalon_collector import AvalonCollector

FIXTURES = Path(__file__).resolve().parent / 'fixtures' / 'avalon'
COMMANDS = ('version', 'summary', 'estats', 'pools')


class _ReplaySocket:
    files = {}

    def __init__(self, *args, **kwargs):
        self._buf = b''

    def settimeout(self, timeout):
        pass

    def connect(self, address):
        pass

    def send(self, data):
        command = json.loads(data)['command']
        self._buf = (FIXTURES / self.files[command]).read_bytes()
        return len(data)

    def recv(self, size):
        out, self._buf = self._buf, b''
        return out

    def close(self):
        pass


def _snapshot(monkeypatch, files):
    replay = type('Replay', (_ReplaySocket,), {'files': files})
    monkeypatch.setattr(avalon_module.socket, 'socket', replay)
    collector = AvalonCollector('postgresql://unused')
    replies = {c: collector._socket_request('10.0.0.1', c) for c in COMMANDS}
    snapshot = collector.normalize_responses(
        'dev', '10.0.0.1', 'dev',
        replies['version'], replies['summary'], replies['estats'], replies['pools'],
    )
    data = asdict(snapshot)
    data.pop('recorded_at')
    return json.loads(json.dumps(data, default=str))


def _files(prefix, estats=None):
    files = {c: f'{prefix}_{c}.raw' for c in COMMANDS}
    if estats:
        files['estats'] = estats
    return files


@pytest.mark.parametrize('estats_file', [None, 'avalon_q_estats_text.raw'], ids=['json', 'plain-text'])
def test_avalon_q_hardware_metrics(monkeypatch, estats_file):
    data = _snapshot(monkeypatch, _files('avalon_q', estats_file))
    hardware = data['hardware']

    assert hardware['temperature_c'] == 65.0
    assert hardware['power_watts'] == 800.0
    assert hardware['fan_speed_rpm'] == 1340
    assert hardware['frequency_mhz'] == 277.75
    assert hardware['voltage'] == 2.81
    assert data['mining']['hashrate_ghs'] == pytest.approx(45851.03727)
    assert data['system']['model_reported'] == 'Q'


def test_avalon_q_real_reply(monkeypatch):
    files = _files('avalon_q')
    files['estats'] = 'avalon_q_real_estats.raw'
    files['version'] = 'avalon_q_real_version.raw'
    data = _snapshot(monkeypatch, files)
    hardware = data['hardware']

    assert hardware['temperature_c'] == 63.0
    assert hardware['power_watts'] == 800.0
    assert hardware['fan_speed_rpm'] == 1426
    assert hardware['frequency_mhz'] == 265.6
    assert hardware['voltage'] == 2.92
    assert data['system']['model_reported'] == 'Q'
    # TODO: memory percent is not asserted. It is derived from a 128 MB total
    # that fits the Nano, and is probably wrong for the Q (MEMFREE[68092]).


def test_nano3s_output_unchanged(monkeypatch):
    expected = json.loads((FIXTURES / 'nano3s_expected.json').read_text())
    assert _snapshot(monkeypatch, _files('nano3s')) == expected


def test_temperature_reads_whole_field_names():
    collector = AvalonCollector('postgresql://unused')
    q_like = {'MM ID0:Summary': "'STATS':{ITemp[36] HBITemp[62] HBOTemp[71] TMax[80] TAvg[60]}"}
    assert collector._parse_temperature_from_stats(q_like) == 71.0
    assert collector._parse_temperature_from_stats({'MM ID0': 'ITemp[-273] OTemp[67] TAvg[89]'}) == 67.0
    assert collector._parse_temperature_from_stats({'MM ID0': 'ITemp[-273] TMax[94] TAvg[89]'}) == 89.0


def test_only_module_zero_is_read():
    collector = AvalonCollector('postgresql://unused')
    two_modules = {'MM ID0': 'PS[0 0 0 0 0 0 1500]', 'MM ID1': 'MPO[999] OTemp[50]'}
    assert collector._parse_power_from_stats(two_modules) == 1500.0
    assert collector._parse_temperature_from_stats(two_modules) == 0.0

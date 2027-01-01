"""
Avalon Nano 3S with the open-source Mujina firmware (for example ixOS).

Mujina has no cgminer API; it serves JSON over HTTP. The device stays an Avalon,
so the values follow what AvalonCollector stores: outlet temperature and core voltage.
"""

import logging
from datetime import datetime, timezone
from urllib.parse import quote

import requests
from collectors.avalon_collector import AvalonCollector
from collectors.http_host import http_host
from collectors.normalized import (
    HardwareMetrics,
    MiningMetrics,
    NormalizedDeviceSnapshot,
    SystemMetrics,
    efficiency_j_per_th,
)
from retrying import retry

logger = logging.getLogger(__name__)

PROTOCOL_MUJINA = 'http_mujina'

MINER_PATH = 'api/v0/miner'
POOLS_PATH = 'api/v0/pools'
SYSTEM_PATH = 'api/v0/system'
DETAIL_PATH = 'nano3s-detail'

NOT_IN_THIS_BUILD = (404, 405, 501)


def board_path(board_name, control):
    return f"api/v0/boards/{quote(str(board_name), safe='')}/{control}"


def is_mujina_reply(data) -> bool:
    return isinstance(data, dict) and isinstance(data.get('boards'), list) and 'uptime_secs' in data


def device_model(miner, system):
    boards = miner.get('boards') or [{}]
    return ((system or {}).get('device') or {}).get('model') or boards[0].get('model')


def firmware_label(system):
    """'ixOS v6.0.0', or None when the firmware does not say."""
    firmware = (system or {}).get('firmware') or {}
    parts = [firmware.get('distribution') or firmware.get('name'), firmware.get('version')]
    return ' '.join(str(p) for p in parts if p)[:100] or None


def _named(items, *names):
    by_name = {item.get('name'): item for item in items or []}
    return next((by_name[name] for name in names if name in by_name), {})


def _temperature(board, name):
    return _named(board.get('temperatures'), name).get('temperature_c')


def _active_pool(pools):
    return max(pools, key=lambda p: (bool(p.get('connected')), p.get('weight') or 0), default={})


def _control_state(fan, tuner, fan_control, paused):
    """What the controls of the miner are set to; None for what the firmware does not say."""
    auto = fan_control.get('auto')
    mode = ('auto' if auto else 'fixed') if isinstance(auto, bool) else None
    percent = fan.get('percent')
    if mode == 'fixed' and fan_control.get('percent') is not None:
        percent = fan_control['percent']
    by_profile = tuner.get('enabled') is True and not tuner.get('target')
    return {
        'fan': {'mode': mode, 'percent': percent},
        'profile': tuner.get('profile') if by_profile else None,
        'paused': paused,
    }


class MujinaCollector(AvalonCollector):
    """Reads Avalon devices whose protocol is http_mujina."""

    DEFAULT_PORT = 80

    def _get_once(self, host, path, missing=()):
        """JSON reply; for a status listed in `missing`, None."""
        response = requests.get(f'http://{host}/{path}', timeout=10, allow_redirects=False)
        if response.status_code in missing:
            return None
        if response.status_code != 200:
            raise requests.exceptions.HTTPError(f'HTTP {response.status_code} for {path}', response=response)
        return response.json()

    @retry(stop_max_attempt_number=3, wait_exponential_multiplier=1000, wait_exponential_max=10000)
    def _get(self, host, path, missing=()):
        return self._get_once(host, path, missing)

    def _get_optional(self, host, path, missing=()):
        """Like _get_once, but a failure gives {}: labels must not mark a hashing miner as offline."""
        try:
            data = self._get_once(host, path, missing)
        except (requests.exceptions.RequestException, ValueError) as e:
            logger.info(f"No {path} from {host}: {e}")
            return {}
        return data if isinstance(data, dict) else {}

    def _read_miner(self, device_ip, port):
        host = http_host(device_ip, port)
        miner = self._get(host, MINER_PATH)
        if not is_mujina_reply(miner):
            raise ValueError(f'{MINER_PATH} is not a Mujina reply')
        pools = self._get_optional(host, POOLS_PATH)
        system = self._get_optional(host, SYSTEM_PATH)
        # 503 until the chips have started
        detail = self._get(host, DETAIL_PATH, missing=(503,)) or {}
        tuner, fan_control = self._read_controls(host, miner)
        return miner, pools.get('pools') or [], system, detail, tuner, fan_control

    def _read_controls(self, host, miner):
        name = (miner['boards'] or [{}])[0].get('name')
        if not name:
            return {}, {}
        return tuple(
            self._get_optional(host, board_path(name, control), missing=NOT_IN_THIS_BUILD)
            for control in ('tuner', 'fan')
        )

    def normalize_responses(
        self, device_id, device_ip, device_name, miner, pools, system, detail, tuner, fan_control,
    ):
        board = (miner.get('boards') or [{}])[0]
        sources = miner.get('sources') or []
        fan = (board.get('fans') or [{}])[0]
        pool = _active_pool(pools) or _active_pool(sources)
        network = system.get('network') or {}

        # The rate in api/v0/miner is computed from the clocks, not measured
        # The flag in api/v0/miner does not stop the chips
        paused = bool(detail.get('paused'))
        hashrate_ghs = 0.0 if paused else float(detail.get('ghsspd') or 0)
        expected_ghs = float(detail.get('ghsmm') or 0) or None

        clocks = [mhz for mhz in detail.get('pll_freq_commanded') or [] if mhz]
        power = _named(board.get('powers'), 'input', 'core').get('power_w')
        chip_c = _temperature(board, 'asic')
        outlet_c = _temperature(board, 'outlet')
        best_share = float(detail.get('best_share_diff') or 0)
        model = device_model(miner, system)

        return NormalizedDeviceSnapshot(
            make=self.MAKE,
            device_id=device_id,
            recorded_at=datetime.now(timezone.utc),
            online=True,
            mining=MiningMetrics(
                hashrate_ghs=hashrate_ghs,
                shares_accepted=sum(s.get('accepted') or 0 for s in sources),
                shares_rejected=sum(s.get('rejected') or 0 for s in sources),
                uptime_seconds=int(miner.get('uptime_secs') or 0),
                best_difficulty=best_share or None,
                pool_url=pool.get('url'),
                pool_user=pool.get('user'),
            ),
            hardware=HardwareMetrics(
                temperature_c=outlet_c if outlet_c is not None else chip_c,
                temperature_chip_c=chip_c,
                power_watts=power,
                efficiency_j_per_th=efficiency_j_per_th(power, hashrate_ghs),
                fan_speed_rpm=fan.get('rpm'),
                fan_speed_percent=fan.get('percent'),
                voltage=_named(board.get('powers'), 'core').get('voltage_v'),
                frequency_mhz=sum(clocks) / len(clocks) if clocks else None,
            ),
            system=SystemMetrics(
                hostname=device_name,
                firmware_version=firmware_label(system),
                model_reported=model,
                expected_hashrate_ghs=expected_ghs,
                primary_pool_url=pool.get('url'),
                primary_pool_user=pool.get('user'),
                wifi_rssi=network.get('rssi_dbm'),
                details={
                    'api_shape': 'mujina',
                    'platform': system.get('platform'),
                    'paused': paused,
                    'chip_temperature_max_c': detail.get('temp_max'),
                    'control_state': _control_state(fan, tuner, fan_control, paused),
                    'device_ip': device_ip,
                },
            ),
        )

    def collect_all_devices(self):
        if self.devices:
            super().collect_all_devices()

    def restart_device(self, device_ip, device_id, device_name, port=None):
        logger.info(f"Automatic restart is not available with Mujina firmware ({device_id})")
        return False

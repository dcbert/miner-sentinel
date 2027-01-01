"""Capability map: which control actions each miner make supports."""

from collectors.mujina_collector import PROTOCOL_MUJINA

# Actions shared across makes that expose write APIs.
# Frontend uses this list to gate Controls UI (never show unsupported buttons).

CAPABILITIES_BY_MAKE = {
    'bitaxe': {
        'reboot': True,
        'fan': True,
        'frequency': True,
        'voltage': True,
        'pause': True,
        'resume': True,
        'set_pool': True,
        'workmode': False,
        'autotune': True,
        'profile': False,
    },
    'avalon': {
        'reboot': True,
        'fan': True,
        # Home Avalon Nano/Mini cgminer does not reliably expose freq/voltage writes
        'frequency': False,
        'voltage': False,
        'pause': False,
        'resume': False,
        'set_pool': False,  # write path not verified for home Avalon cgminer
        'workmode': True,
        'autotune': True,
        'profile': False,
    },
    'nmaxe': {
        'reboot': True,
        'fan': True,
        'frequency': True,
        'voltage': True,
        'pause': False,
        'resume': False,
        'set_pool': True,
        'workmode': False,
        'autotune': False,
        'profile': False,
    },
    'nerdnos': {
        'reboot': False,
        'fan': False,
        'frequency': False,
        'voltage': False,
        'pause': False,
        'resume': False,
        'set_pool': False,
        'workmode': False,
        'autotune': False,
        'profile': False,
    },
}

# Firmware that replaces the original one and has its own controls
CAPABILITIES_BY_PROTOCOL = {
    ('avalon', PROTOCOL_MUJINA): {
        'reboot': True,
        'fan': True,
        'frequency': False,
        'voltage': False,
        'pause': True,
        'resume': True,
        'set_pool': True,
        'workmode': False,
        'autotune': False,
        'profile': True,
    },
}

NO_CAPABILITIES = dict.fromkeys(CAPABILITIES_BY_MAKE['bitaxe'], False)

# Human labels for Activity / AlertEvent rows
ACTION_EVENT_TYPES = {
    'reboot': 'user_reboot',
    'fan': 'fan_changed',
    'frequency': 'frequency_changed',
    'voltage': 'voltage_changed',
    'pause': 'mining_paused',
    'resume': 'mining_resumed',
    'set_pool': 'pool_changed',
    'workmode': 'workmode_changed',
    'profile': 'profile_changed',
}


def capabilities_for_make(make: str, protocol: str | None = None) -> dict:
    make = (make or '').lower()
    if protocol == PROTOCOL_MUJINA:
        return dict(CAPABILITIES_BY_PROTOCOL.get((make, protocol), NO_CAPABILITIES))
    return dict(CAPABILITIES_BY_MAKE.get(make, NO_CAPABILITIES))


def event_type_for_action(action: str) -> str:
    return ACTION_EVENT_TYPES.get(action, f'control_{action}')

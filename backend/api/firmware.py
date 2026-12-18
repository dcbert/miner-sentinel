"""Firmware status per device, from the installed version and the cached upstream release."""
import re

from .models import CollectorSettings, Device, DeviceSystemInfo, FirmwareRelease

FAMILY_BITAXE = 'bitaxe'
FAMILY_NERDQAXE = 'nerdqaxe'

STATE_UP_TO_DATE = 'up_to_date'
STATE_UPDATE = 'update_available'
STATE_NO_FEED = 'no_feed'
STATE_DISABLED = 'disabled'
STATE_CHECK_FAILED = 'check_failed'
STATE_PENDING = 'pending'
STATE_UNKNOWN = 'unknown'


def parse_version(value):
    """Numeric tuple from strings like 'v2.15.4' or '2.15.4-12-gabc'; None when not parseable."""
    match = re.match(r'^\s*v?(\d+(?:\.\d+)*)', value or '')
    if not match:
        return None
    return tuple(int(part) for part in match.group(1).split('.'))


def _is_older(installed, latest):
    a, b = parse_version(installed), parse_version(latest)
    if a is None or b is None:
        return None
    width = max(len(a), len(b))
    a += (0,) * (width - len(a))
    b += (0,) * (width - len(b))
    return a < b


def firmware_family(device, system):
    """Release feed family for a device, or None when no public feed exists."""
    if device.make != Device.MAKE_BITAXE:
        return None
    details = (system.details if system else None) or {}
    labels = [details.get('device_model'), system.hostname if system else None, device.model]
    if any((label or '').lower().startswith('nerd') for label in labels):
        return FAMILY_NERDQAXE
    return FAMILY_BITAXE


def installed_version(device, system):
    if system is None:
        return None
    details = system.details or {}
    if device.make == Device.MAKE_AVALON:
        return details.get('lversion') or system.firmware_version
    return details.get('version') or system.firmware_version


def build_firmware_status():
    settings = CollectorSettings.get_settings()
    enabled = settings.firmware_check_enabled
    releases = {r.family: r for r in FirmwareRelease.objects.all()}
    entries = []
    for device in Device.objects.filter(is_active=True).order_by('make', 'name'):
        system = DeviceSystemInfo.objects.filter(device=device).first()
        installed = installed_version(device, system)
        family = firmware_family(device, system)
        release = releases.get(family) if family else None
        entry = {
            'device': device.id,
            'make': device.make,
            'device_id': device.device_id,
            'family': family,
            'installed_version': installed,
            'latest_version': None,
            'release_url': None,
            'published_at': None,
            'checked_at': None,
            'check_failed': False,
            'state': STATE_UNKNOWN,
        }
        if family is None:
            entry['state'] = STATE_NO_FEED
        elif not enabled:
            entry['state'] = STATE_DISABLED
        elif release is None or release.checked_at is None:
            entry['state'] = STATE_PENDING
        else:
            entry['checked_at'] = release.checked_at
            entry['check_failed'] = bool(release.error)
            if release.latest_version:
                entry.update(
                    latest_version=release.latest_version,
                    release_url=release.release_url,
                    published_at=release.published_at,
                )
                older = _is_older(installed, release.latest_version)
                if older is None:
                    entry['state'] = STATE_UNKNOWN
                else:
                    entry['state'] = STATE_UPDATE if older else STATE_UP_TO_DATE
            else:
                entry['state'] = STATE_CHECK_FAILED
        entries.append(entry)
    return {
        'enabled': enabled,
        'updates_available': sum(1 for e in entries if e['state'] == STATE_UPDATE),
        'devices': entries,
    }

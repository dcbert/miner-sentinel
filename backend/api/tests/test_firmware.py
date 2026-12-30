"""Firmware status: family detection, version comparison and the /api/firmware/ endpoint."""
import pytest
from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APIClient

from api.firmware import parse_version
from api.models import CollectorSettings, Device, DeviceSystemInfo, FirmwareRelease


@pytest.fixture
def client(db):
    c = APIClient()
    c.force_authenticate(user=User.objects.create_superuser(username='u', password='p'))
    return c


def _device(make, device_id, version, details=None, hostname=None, firmware_version=None):
    device = Device.objects.create(
        device_id=device_id, name=device_id, make=make, ip_address='10.0.0.2', is_active=True,
    )
    DeviceSystemInfo.objects.create(
        device=device,
        recorded_at=timezone.now(),
        hostname=hostname,
        firmware_version=firmware_version or version,
        details={'version': version, **(details or {})},
    )
    return device


def _release(family, version, error=None):
    return FirmwareRelease.objects.create(
        family=family,
        latest_version=version,
        release_url=f'https://github.com/example/{family}/releases/tag/{version}',
        published_at=timezone.now(),
        checked_at=timezone.now(),
        last_success_at=timezone.now(),
        error=error,
    )


def _entry(client, device_id):
    data = client.get('/api/firmware/').data
    return next(e for e in data['devices'] if e['device_id'] == device_id), data


@pytest.mark.parametrize('value,expected', [
    ('v2.15.4', (2, 15, 4)),
    ('2.15.4-12-gabc', (2, 15, 4)),
    ('v1.1.3', (1, 1, 3)),
    ('25021401_56abae7', (25021401,)),
    ('', None),
    (None, None),
    ('abc', None),
])
def test_parse_version(value, expected):
    assert parse_version(value) == expected


@pytest.mark.django_db
def test_bitaxe_update_available(client):
    _device('bitaxe', 'gamma', 'v2.15.4', {'device_model': None}, hostname='Bitaxe-gamma.local')
    _release('bitaxe', 'v2.15.5')
    entry, data = _entry(client, 'gamma')
    assert entry['state'] == 'update_available'
    assert entry['family'] == 'bitaxe'
    assert entry['latest_version'] == 'v2.15.5'
    assert entry['release_url'].endswith('v2.15.5')
    assert data['updates_available'] == 1


@pytest.mark.django_db
def test_bitaxe_up_to_date(client):
    _device('bitaxe', 'gamma', 'v2.15.4')
    _release('bitaxe', 'v2.15.4')
    entry, data = _entry(client, 'gamma')
    assert entry['state'] == 'up_to_date'
    assert data['updates_available'] == 0


@pytest.mark.django_db
def test_nerd_board_uses_nerdqaxe_feed(client):
    _device('bitaxe', 'nerd', 'v1.1.3', {'device_model': 'NerdQAxe++'}, hostname='NerdQAxe++')
    _release('bitaxe', 'v2.15.4')
    _release('nerdqaxe', 'v1.1.3')
    entry, _ = _entry(client, 'nerd')
    assert entry['family'] == 'nerdqaxe'
    assert entry['state'] == 'up_to_date'


@pytest.mark.django_db
def test_nerd_detected_from_hostname(client):
    _device('bitaxe', 'nerd', 'v1.1.2', hostname='nerdaxe-office')
    _release('nerdqaxe', 'v1.1.3')
    entry, _ = _entry(client, 'nerd')
    assert entry['family'] == 'nerdqaxe'
    assert entry['state'] == 'update_available'


@pytest.mark.django_db
def test_avalon_has_no_feed(client):
    _device('avalon', 'nano', '4.11.1', {'lversion': '25021401_56abae7'})
    entry, data = _entry(client, 'nano')
    assert entry['state'] == 'no_feed'
    assert entry['installed_version'] == '25021401_56abae7'
    assert data['updates_available'] == 0


@pytest.mark.django_db
def test_never_checked_is_pending(client):
    _device('bitaxe', 'gamma', 'v2.15.4')
    entry, _ = _entry(client, 'gamma')
    assert entry['state'] == 'pending'


@pytest.mark.django_db
def test_failed_check_without_release_data(client):
    _device('bitaxe', 'gamma', 'v2.15.4')
    FirmwareRelease.objects.create(family='bitaxe', checked_at=timezone.now(), error='timeout')
    entry, _ = _entry(client, 'gamma')
    assert entry['state'] == 'check_failed'
    assert entry['check_failed'] is True
    assert entry['checked_at'] is not None


@pytest.mark.django_db
def test_failed_check_keeps_last_good_release(client):
    _device('bitaxe', 'gamma', 'v2.15.4')
    _release('bitaxe', 'v2.15.5', error='timeout')
    entry, _ = _entry(client, 'gamma')
    assert entry['state'] == 'update_available'
    assert entry['check_failed'] is True


@pytest.mark.django_db
def test_disabled_setting_hides_updates(client):
    _device('bitaxe', 'gamma', 'v2.15.4')
    _release('bitaxe', 'v2.15.5')
    settings = CollectorSettings.get_settings()
    settings.firmware_check_enabled = False
    settings.save()
    entry, data = _entry(client, 'gamma')
    assert entry['state'] == 'disabled'
    assert data['enabled'] is False
    assert data['updates_available'] == 0


@pytest.mark.django_db
def test_unparseable_installed_version_is_unknown(client):
    _device('bitaxe', 'gamma', 'custom-build')
    _release('bitaxe', 'v2.15.5')
    entry, data = _entry(client, 'gamma')
    assert entry['state'] == 'unknown'
    assert data['updates_available'] == 0


@pytest.mark.django_db
def test_setting_defaults_on_and_is_writable(client):
    assert client.get('/api/settings/collector/').data['firmware_check_enabled'] is True
    resp = client.post('/api/settings/collector/', {'firmware_check_enabled': False}, format='json')
    assert resp.status_code == 200
    assert CollectorSettings.get_settings().firmware_check_enabled is False


@pytest.mark.django_db
def test_requires_authentication(db):
    assert APIClient().get('/api/firmware/').status_code in (401, 403)

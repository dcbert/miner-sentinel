from datetime import datetime, timedelta, timezone

import pytest

from api.models import AlertEvent, Device, DeviceHardwareStats, DeviceMiningStats, DeviceSystemInfo, TuningRun
from api.setting_changes import build_changes, build_settings

NOW = datetime(2026, 3, 20, 12, 0, tzinfo=timezone.utc)

pytestmark = pytest.mark.django_db


def make_device(make='bitaxe'):
    return Device.objects.create(
        device_id=f'{make}-1', name=make, make=make, protocol='http_axeos', ip_address='192.0.2.1',
    )


def readings(device, start_hours, stop_hours, ghs=1000, watts=20, mhz=500, mv=1100, version='v1', temp=60):
    at = NOW - timedelta(hours=start_hours)
    rows = ([], [], [])
    while at < NOW - timedelta(hours=stop_hours):
        rows[0].append(DeviceMiningStats(device=device, recorded_at=at, hashrate_ghs=ghs))
        rows[1].append(DeviceHardwareStats(
            device=device, recorded_at=at, power_watts=watts, frequency_mhz=mhz, temperature_c=temp,
        ))
        rows[2].append(DeviceSystemInfo(
            device=device, recorded_at=at, firmware_version=version, details={'core_voltage': mv},
        ))
        at += timedelta(minutes=10)
    for row in rows:
        type(row[0]).objects.bulk_create(row)


def test_change_on_the_miner_itself_is_found_and_measured():
    device = make_device()
    readings(device, 72, 24)
    readings(device, 24, 0, ghs=1100, watts=25, mhz=575, mv=1150, temp=66)
    [change] = build_changes(NOW)
    assert sorted((i['kind'], str(i['from']), str(i['to'])) for i in change['items']) == [
        ('frequency', '500', '575'), ('voltage', '1100', '1150'),
    ]
    assert change['before']['hashrate_ghs'] == 1000 and change['after']['hashrate_ghs'] == 1100
    assert change['before']['efficiency_j_per_th'] == 20
    assert change['after']['temperature_c'] == 66
    assert change['after']['hours'] == pytest.approx(23, abs=0.2)


def test_tuning_run_that_ends_where_it_started_is_no_change():
    device = make_device()
    readings(device, 48, 24)
    readings(device, 24, 23.5, mhz=550)
    readings(device, 23.5, 23, mhz=600)
    readings(device, 23, 0)
    assert build_changes(NOW) == []


def test_new_change_is_still_measuring():
    device = make_device()
    readings(device, 48, 3)
    readings(device, 3, 0, version='v2')
    [change] = build_changes(NOW)
    assert change['items'] == [{'kind': 'firmware', 'from': 'v1', 'to': 'v2'}]
    assert change['after'] is None and change['measuring'] is True


def test_update_is_found_behind_a_reading_without_a_version():
    device = make_device()
    readings(device, 48, 24)
    readings(device, 24, 23.5, version='', mv=None)
    readings(device, 23.5, 0, version='v2')
    [change] = build_changes(NOW)
    assert change['items'] == [{'kind': 'firmware', 'from': 'v1', 'to': 'v2'}]


def test_comparison_stops_at_the_next_change():
    device = make_device()
    readings(device, 72, 48, ghs=1000, mhz=500)
    readings(device, 48, 24, ghs=1100, mhz=550)
    readings(device, 24, 0, ghs=1200, mhz=600)
    newest, oldest = build_changes(NOW)
    assert (oldest['before']['hashrate_ghs'], oldest['after']['hashrate_ghs']) == (1000, 1100)
    assert (newest['before']['hashrate_ghs'], newest['after']['hashrate_ghs']) == (1100, 1200)


@pytest.mark.parametrize('kind, label', [('workmode', 'High'), ('profile', 'Max hash')])
def test_mode_comes_from_the_log_and_a_failed_one_is_left_out(kind, label):
    device = make_device('avalon')
    readings(device, 72, 0)
    for hours, success in ((36, True), (10, False)):
        event = AlertEvent.objects.create(
            event_type=f'{kind}_changed', device=device, message='x',
            payload={'success': success, 'result': {'params': {'label': label}}},
        )
        AlertEvent.objects.filter(pk=event.pk).update(created_at=NOW - timedelta(hours=hours))
    [change] = build_changes(NOW)
    assert change['items'] == [{'kind': kind, 'from': None, 'to': label}]


@pytest.mark.parametrize('params, shown', [
    ({'autofanspeed': 0, 'fanspeed': 50}, '50%'), ({'autofanspeed': 1}, 'automatic'),
    ({'percent': 40, 'auto': False}, '40%'), ({'percent': None, 'auto': True}, 'automatic'),
])
def test_fan_value_of_each_make(params, shown):
    device = make_device()
    readings(device, 48, 0)
    event = AlertEvent.objects.create(
        event_type='fan_changed', device=device, message='x', payload={'success': True, 'result': {'params': params}},
    )
    AlertEvent.objects.filter(pk=event.pk).update(created_at=NOW - timedelta(hours=24))
    [change] = build_changes(NOW)
    assert change['items'] == [{'kind': 'fan', 'from': None, 'to': shown}]


def test_work_mode_set_by_auto_tune():
    device = make_device('avalon')
    readings(device, 72, 0)
    TuningRun.objects.create(
        device=device, device_make='avalon', device_key=device.device_id, status='completed', goal='efficiency',
        original={'workmode': 2}, result={'best_index': 0, 'applied': 'best'},
        steps=[{'index': 0, 'workmode': 0, 'label': 'Eco work mode'}, {'index': 1, 'workmode': 1, 'label': 'Standard work mode'}],
        finished_at=NOW - timedelta(hours=30),
    )
    [change] = build_changes(NOW)
    assert change['items'] == [{'kind': 'workmode', 'from': None, 'to': 'Eco'}]


def test_avalon_frequency_is_not_a_user_change():
    device = make_device('avalon')
    readings(device, 48, 24, mhz=400)
    readings(device, 24, 0, mhz=420)
    assert build_changes(NOW) == []
    assert build_settings(NOW) == []


def test_settings_are_sorted_by_efficiency():
    device = make_device()
    readings(device, 72, 48, ghs=1000, watts=20, mhz=500)
    readings(device, 48, 4, ghs=1200, watts=30, mhz=600, mv=1200)
    readings(device, 4, 0, ghs=1300, watts=40, mhz=650)
    [miner] = build_settings(NOW)
    assert [(s['frequency_mhz'], s['core_voltage_mv'], s['efficiency_j_per_th']) for s in miner['settings']] == [
        (500, 1100, 20), (600, 1200, 25),
    ]
    assert miner['settings'][1]['hours'] == 44
    assert not any(s['is_current'] for s in miner['settings'])

from datetime import datetime, timedelta, timezone

import pytest
from django.contrib.auth.models import User
from rest_framework.test import APIClient

from api.fleet_history import build_energy, build_performance, time_cells, zone_from
from api.miners import build_summary
from api.models import (
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
    PoolStats,
)
from api.tariff import average_rate, in_period
from api.time_window import TimeWindow

UTC = timezone.utc
END = datetime(2026, 3, 10, 0, 0, tzinfo=UTC)
ADDRESS = 'bc1qowner'


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    monkeypatch.setattr('api.fleet_history.timezone.now', lambda: END)


def window(hours, end=END):
    return TimeWindow(end - timedelta(hours=hours), end, hours, max(1, hours // 24))


def make_device(name, make='bitaxe', expected=None):
    device = Device.objects.create(
        device_id=name, name=name, make=make, protocol='http_axeos', ip_address='192.0.2.1',
        created_at=END - timedelta(days=60),
    )
    if expected:
        DeviceSystemInfo.objects.create(
            device=device, recorded_at=END - timedelta(days=50), expected_hashrate_ghs=expected,
        )
    return device


def readings(device, start_hours, stop_hours, ghs, watts=None, user=ADDRESS, url=None, every=10):
    """One reading every 10 minutes (or `every`), from start_hours to stop_hours before END."""
    at = END - timedelta(hours=start_hours) + timedelta(minutes=1)
    mining, hardware = [], []
    while at < END - timedelta(hours=stop_hours):
        mining.append(DeviceMiningStats(device=device, recorded_at=at, hashrate_ghs=ghs, pool_user=user, pool_url=url))
        if watts is not None:
            hardware.append(DeviceHardwareStats(device=device, recorded_at=at, power_watts=watts))
        at += timedelta(minutes=every)
    DeviceMiningStats.objects.bulk_create(mining)
    DeviceHardwareStats.objects.bulk_create(hardware)


def by_name(data):
    return {m['name']: m for m in data['miners']}


@pytest.mark.django_db
class TestPerformance:
    def test_offline_and_slow_add_up_with_reached(self):
        steady = make_device('steady', expected=1000)
        weak = make_device('weak', expected=1000)
        readings(steady, 48, 0, 1000)
        readings(weak, 48, 24, 1000)
        readings(weak, 12, 0, 500)
        data = build_performance(window(24), UTC)
        assert [m['name'] for m in data['miners']] == ['weak', 'steady']
        assert by_name(data)['steady']['reached_percent'] == 100.0
        row = by_name(data)['weak']
        assert (row['reached_percent'], row['offline_percent'], row['slow_percent']) == (25.0, 50.0, 25.0)
        assert row['lost_ghs'] == 750
        assert data['fleet'] == {'reached_percent': 62.5, 'offline_percent': 25.0, 'slow_percent': 12.5}

    def test_cells_show_when(self):
        steady = make_device('steady', expected=1000)
        weak = make_device('weak', expected=1000)
        readings(steady, 96, 0, 1000)
        readings(weak, 96, 48, 1000)
        readings(weak, 24, 0, 1000)
        data = build_performance(window(96), UTC)
        assert data['cell_unit'] == 'day' and len(data['cells']) == 4
        assert [c['reached_percent'] for c in by_name(data)['weak']['cells']] == [100.0, 100.0, 0.0, 100.0]

    def test_time_without_any_reading_is_not_lost(self):
        for name in ('a', 'b'):
            device = make_device(name, expected=1000)
            readings(device, 24, 12, 1000)
            readings(device, 6, 0, 1000)
        assert build_performance(window(24), UTC)['fleet']['reached_percent'] == 100.0

    def test_collector_that_was_off_at_the_start_is_not_lost(self):
        for name in ('a', 'b'):
            device = make_device(name, expected=1000)
            readings(device, 72, 24, 1000)
            readings(device, 12, 0, 1000)
        assert build_performance(window(24), UTC)['fleet']['reached_percent'] == 100.0

    def test_a_miner_that_stopped_weeks_ago_is_offline(self):
        readings(make_device('steady', expected=1000), 24 * 8, 0, 1000)
        dead = make_device('dead', make='avalon')
        readings(dead, 24 * 40, 24 * 28, 4000, every=60)
        row = by_name(build_performance(window(24 * 7), UTC))['dead']
        assert (row['normal_ghs'], row['offline_percent']) == (4000, 100.0)

    def test_the_future_is_not_offline(self):
        now = END
        device = make_device('now', expected=1000)
        DeviceMiningStats.objects.bulk_create([
            DeviceMiningStats(device=device, recorded_at=now - timedelta(minutes=10 * n), hashrate_ghs=1000)
            for n in range(80)
        ])
        data = build_performance(TimeWindow(now - timedelta(hours=12), now + timedelta(hours=12), 24, 1), UTC)
        assert by_name(data)['now']['offline_percent'] == 0
        assert len(data['cells']) <= 13

    def test_slow_polling_has_no_empty_cells(self):
        settings = CollectorSettings.get_settings()
        settings.polling_interval_minutes = 60
        settings.save()
        readings(make_device('steady', expected=1000), 48, 0, 1000, every=60)
        data = build_performance(window(24), UTC)
        assert data['cell_hours'] == 2 and len(data['cells']) == 12
        assert all(data['miners'][0]['cells'])

    def test_a_miner_without_expected_value_is_compared_with_itself(self):
        avalon = make_device('avalon', make='avalon')
        readings(avalon, 24 * 10, 24, 4000)
        readings(avalon, 24, 0, 3000)
        row = by_name(build_performance(window(24), UTC))['avalon']
        assert row['normal_source'] == 'usual' and row['normal_ghs'] == 4000
        assert row['reached_percent'] == 75.0

    def test_too_little_history_gives_no_judgement(self):
        new = make_device('new', make='avalon')
        readings(new, 24, 0, 4000)
        data = build_performance(window(24), UTC)
        assert by_name(data)['new']['reached_percent'] is None
        assert data['fleet']['reached_percent'] is None

    def test_jitter_around_the_normal_level_is_no_loss(self):
        device = make_device('swing', expected=1000)
        readings(device, 24, 12, 1200)
        readings(device, 12, 0, 800)
        row = by_name(build_performance(window(24), UTC))['swing']
        assert row['reached_percent'] == pytest.approx(100, abs=0.2)

    def test_extra_hashrate_does_not_hide_time_offline(self):
        steady = make_device('steady', expected=1000)
        fast = make_device('fast', expected=1000)
        readings(steady, 24, 0, 1000)
        readings(fast, 48, 12, 2000)
        row = by_name(build_performance(window(24), UTC))['fast']
        assert (row['reached_percent'], row['offline_percent'], row['slow_percent']) == (50.0, 50.0, 0.0)
        assert row['average_ghs'] == 1000

    def test_expected_value_follows_a_new_frequency(self):
        device = make_device('tuned', expected=1000)
        DeviceSystemInfo.objects.create(
            device=device, recorded_at=END - timedelta(hours=12), expected_hashrate_ghs=1200,
        )
        readings(device, 24, 12, 1000)
        readings(device, 12, 0, 1200)
        row = by_name(build_performance(window(24), UTC))['tuned']
        assert row['reached_percent'] == 100.0 and row['normal_ghs'] == 1200


@pytest.mark.django_db
class TestPoolComparison:
    def setup_pool(self, ghs, hours=48):
        settings = CollectorSettings.get_settings()
        settings.pool_type, settings.ckpool_address = 'ckpool', ADDRESS
        settings.save()
        PoolStats.objects.bulk_create([
            PoolStats(
                pool_type='ckpool', pool_address=ADDRESS, hashrate_1m_ghs=ghs,
                recorded_at=END - timedelta(minutes=10 * n + 5),
            )
            for n in range(hours * 6)
        ])

    def test_counts_only_miners_on_this_pool(self):
        self.setup_pool(900)
        readings(make_device('here', expected=1000), 48, 0, 1000, user=f'{ADDRESS}.here')
        readings(make_device('there', expected=1000), 48, 0, 5000, user='bc1qother')
        pool = build_performance(window(48), UTC)['pool']
        assert (pool['miners_ghs'], pool['pool_ghs'], pool['difference_percent']) == (1000, 900, -10.0)
        assert pool['miners_not_counted'] == 1

    def test_the_same_address_on_another_pool_is_not_counted(self):
        self.setup_pool(900)
        readings(make_device('here', expected=1000), 48, 0, 1000, url='stratum+tcp://eusolo.ckpool.org:3333')
        readings(make_device('own', expected=1000), 48, 0, 1000, url='192.0.2.9')
        readings(make_device('there', expected=1000), 48, 0, 5000, url='public-pool.io')
        settings = CollectorSettings.get_settings()
        pool = build_performance(window(48), UTC)['pool']
        assert (pool['miners_ghs'], pool['miners_not_counted']) == (1000, 2)
        settings.ckpool_url = 'http://192.0.2.9'
        settings.save()
        assert build_performance(window(48), UTC)['pool']['miners_ghs'] == 2000

    def test_needs_about_a_day(self):
        self.setup_pool(900, hours=10)
        readings(make_device('here', expected=1000), 48, 0, 1000)
        pool = build_performance(window(24), UTC)['pool']
        assert pool['enough_data'] is False and pool['difference_percent'] is None


@pytest.mark.django_db
class TestEnergy:
    def test_measured_energy_and_the_period_before(self):
        settings = CollectorSettings.get_settings()
        settings.energy_rate = 0.2
        settings.save()
        device = make_device('heater')
        readings(device, 48, 24, 1000, watts=500)
        readings(device, 24, 0, 1000, watts=1000)
        data = build_energy(window(24), UTC)
        assert data['used'] == {'kwh': 24.0, 'cost': 4.8}
        assert data['previous'] == {'kwh': 12.0, 'cost': 2.4}
        assert data['miners'][0]['previous_kwh'] == 12.0
        assert data['measured_percent'] == 100.0

    def test_no_comparison_with_a_period_that_was_hardly_measured(self):
        device = make_device('heater')
        readings(device, 49, 47, 1000, watts=1000)
        readings(device, 24, 0, 1000, watts=1000)
        assert build_energy(window(24), UTC)['previous'] is None
        half = make_device('half')
        readings(half, 24 * 5, 24 * 4 - 12, 1000, watts=1000)
        data = build_energy(window(24, END - timedelta(days=3)), UTC)
        assert data['measured_percent'] == 50.0 and data['previous'] is None

    @pytest.mark.parametrize('polling', [2, 60])
    def test_part_of_a_slot_counts_as_a_part(self, polling):
        settings = CollectorSettings.get_settings()
        settings.polling_interval_minutes = polling
        settings.save()
        readings(make_device('heater'), 48, 0, 1000, watts=1000)
        end = END - timedelta(hours=1, minutes=5)
        assert build_energy(window(6, end), UTC)['used']['kwh'] == pytest.approx(6, abs=0.01)

    def test_earlier_slower_polling_uses_the_same_energy(self):
        device = make_device('heater', expected=1000)
        readings(device, 24 * 4, 48, 1000, watts=100, every=30)
        readings(device, 48, 0, 1000, watts=100)
        data = build_energy(window(24 * 4), UTC)
        assert data['used']['kwh'] == pytest.approx(9.6, abs=0.1) and data['measured_percent'] > 99
        assert build_performance(window(24 * 4), UTC)['fleet']['reached_percent'] == pytest.approx(100, abs=0.5)

    def test_names_a_miner_that_reports_no_power(self):
        readings(make_device('heater'), 24, 0, 1000, watts=100)
        readings(make_device('silent'), 24, 0, 1000)
        assert build_energy(window(24), UTC)['without_power'] == ['silent']

    def test_says_when_older_readings_are_deleted(self):
        settings = CollectorSettings.get_settings()
        settings.metrics_retention_days = 30
        settings.save()
        now = END
        assert build_energy(window(24 * 90, now), UTC)['history_days'] == 30
        assert build_energy(window(24 * 30, now), UTC)['history_days'] is None
        assert build_performance(window(24 * 90, now), UTC)['history_days'] == 30

    def test_no_comparison_without_a_full_period_before(self):
        readings(make_device('new'), 30, 0, 1000, watts=100)
        assert build_energy(window(24), UTC)['previous'] is None

    def test_second_price_uses_local_time(self):
        settings = CollectorSettings.get_settings()
        settings.energy_rate, settings.energy_second_rate = 0.3, 0.1
        settings.energy_second_rate_enabled = True
        settings.energy_second_rate_start, settings.energy_second_rate_end = '23:00', '07:00'
        settings.save()
        device = make_device('night')
        # 22:00 to 24:00 UTC is 23:00 to 01:00 in Rome
        readings(device, 2, 0, 1000, watts=1000)
        rome = build_energy(window(24), zone_from({'tz': 'Europe/Rome'}))
        utc = build_energy(window(24), UTC)
        assert rome['second_rate']['kwh'] == 2.0 and rome['used']['cost'] == 0.2
        assert utc['second_rate']['kwh'] == 1.0 and utc['used']['cost'] == 0.4


class TestTariff:
    def test_average_rate(self):
        assert average_rate(0.3, False, 0.1, '23:00', '07:00') == 0.3
        assert average_rate(0.3, True, 0.1, '23:00', '07:00') == pytest.approx(0.3 - 0.2 / 3)
        assert average_rate(0.3, True, 0.1, '08:00', '08:00') == 0.3

    def test_period_over_midnight(self):
        assert in_period(23 * 60, 22 * 60, 6 * 60) and in_period(0, 22 * 60, 6 * 60)
        assert not in_period(6 * 60, 22 * 60, 6 * 60)

    @pytest.mark.django_db
    def test_daily_cost_uses_both_prices(self):
        settings = CollectorSettings.get_settings()
        settings.energy_rate, settings.energy_second_rate = 0.4, 0.2
        settings.energy_second_rate_enabled = True
        settings.energy_second_rate_start, settings.energy_second_rate_end = '00:00', '12:00'
        settings.save()
        device = make_device('now')
        device.last_seen_at = END
        device.save()
        readings(device, 1, 0, 1000, watts=1000)
        assert build_summary(END)['fleet']['energy_cost_per_day'] == pytest.approx(7.2)


def test_day_cells_follow_the_clock_change():
    rome = zone_from({'tz': 'Europe/Rome'})
    end = datetime(2026, 3, 31, tzinfo=UTC)
    unit, cells = time_cells(end - timedelta(days=5), end, rome)
    assert unit == 'day'
    assert {datetime.fromtimestamp(c, tz=rome).hour for c in cells} == {0}
    assert 23 * 3600 in {b - a for a, b in zip(cells, cells[1:])}


def test_unknown_time_zone_is_utc():
    assert str(zone_from({'tz': '../etc/passwd'})) == 'UTC'
    assert str(zone_from({'tz': 'Mars/Base'})) == 'UTC'


@pytest.mark.django_db
@pytest.mark.parametrize('path', ['performance', 'energy', 'changes', 'settings'])
def test_endpoints_need_a_login_and_answer_without_data(path):
    client = APIClient()
    assert client.get(f'/api/analytics/{path}/').status_code in (401, 403)
    client.force_authenticate(User.objects.create_user('u', password='a-long-password-1'))
    assert client.get(f'/api/analytics/{path}/').status_code == 200

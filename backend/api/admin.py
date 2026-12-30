from django.contrib import admin
from django.contrib.auth import admin as auth_admin  # noqa: F401  registers User and Group
from django.contrib.auth.models import Group, User
from django.http import HttpResponseForbidden

from .auth_backend import LimitedAdminLoginForm
from .models import (
    AlertEvent,
    CollectorSettings,
    Device,
    DeviceHardwareStats,
    DeviceMiningStats,
    DeviceSystemInfo,
    PoolStats,
)

# Users are managed in the app, where the password rules and the last-admin rule apply
admin.site.unregister(User)
admin.site.unregister(Group)
admin.site.login_form = LimitedAdminLoginForm
admin.site.has_permission = lambda request: request.user.is_active and request.user.is_superuser
admin.site.password_change = lambda request, extra_context=None: HttpResponseForbidden(
    'Change your password in MinerSentinel: Settings, Users.')


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ('device_id', 'name', 'make', 'protocol', 'ip_address', 'is_active', 'last_seen_at')
    list_filter = ('make', 'protocol', 'is_active')
    search_fields = ('device_id', 'name', 'ip_address')
    readonly_fields = ('created_at',)


@admin.register(AlertEvent)
class AlertEventAdmin(admin.ModelAdmin):
    list_display = (
        'event_type', 'severity', 'device_name', 'device_make', 'created_at',
        'acknowledged_at', 'resolved_at', 'muted_until',
    )
    list_filter = ('severity', 'event_type', 'device_make')
    search_fields = ('message', 'device_name', 'device_key', 'fingerprint')
    readonly_fields = ('created_at', 'last_notified_at')
    date_hierarchy = 'created_at'


@admin.register(DeviceMiningStats)
class DeviceMiningStatsAdmin(admin.ModelAdmin):
    list_display = ('device', 'recorded_at', 'hashrate_ghs', 'shares_accepted', 'shares_rejected', 'best_difficulty')
    list_filter = ('device__make', 'recorded_at')
    readonly_fields = ('created_at',)
    date_hierarchy = 'recorded_at'


@admin.register(DeviceHardwareStats)
class DeviceHardwareStatsAdmin(admin.ModelAdmin):
    list_display = ('device', 'recorded_at', 'temperature_c', 'power_watts', 'efficiency_j_per_th')
    list_filter = ('device__make', 'recorded_at')
    readonly_fields = ('created_at',)
    date_hierarchy = 'recorded_at'


@admin.register(DeviceSystemInfo)
class DeviceSystemInfoAdmin(admin.ModelAdmin):
    list_display = ('device', 'recorded_at', 'hostname', 'model_reported', 'firmware_version')
    list_filter = ('device__make', 'recorded_at')
    readonly_fields = ('created_at',)
    date_hierarchy = 'recorded_at'


@admin.register(PoolStats)
class UnifiedPoolStatsAdmin(admin.ModelAdmin):
    list_display = ('pool_type', 'pool_address', 'recorded_at', 'hashrate_1m_ghs', 'workers', 'best_share')
    list_filter = ('pool_type', 'recorded_at')
    search_fields = ('pool_address',)
    readonly_fields = ('created_at',)
    date_hierarchy = 'recorded_at'


@admin.register(CollectorSettings)
class CollectorSettingsAdmin(admin.ModelAdmin):
    list_display = ('pool_type', 'polling_interval_minutes', 'telegram_enabled', 'discord_enabled', 'updated_at')
    readonly_fields = ('updated_at', 'created_at')

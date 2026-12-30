"""
Data Collection Service for MinerSentinel Dashboard
Polls Bitaxe and Avalon devices and CKPool/PublicPool periodically and stores data in Postgres.
Settings are loaded from the database (collector_settings table).
"""

import logging
import os
import time
from datetime import datetime, timedelta, timezone

import psycopg2
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
from collectors.avalon_collector import AvalonCollector
from collectors.bitaxe_collector import BitAxeCollector
from collectors.btcpowlab_collector import collect_btcpowlab_data
from collectors.ckpool_collector import collect_ckpool_data
from collectors.firmware_releases import refresh_firmware_releases
from collectors.mujina_collector import PROTOCOL_MUJINA, MujinaCollector
from collectors.nerdnos_collector import NerdNOSCollector
from collectors.nmaxe_collector import NMAxeCollector
from collectors.parasite_collector import collect_parasite_data
from collectors.publicpool_collector import collect_publicpool_data
from decouple import config
from diagnostics import device_diagnostics
from flask import Flask, jsonify, request
from notifications.block_detector import check_block_events
from notifications.emitter import emit_alert, resolve_open_alerts
from notifications.health_checks import check_pool_staleness
from notifications.push_notifier import push_notifier_from_settings
from notifications.weekly_summary import send_weekly_summary_if_due
from polling import PollRunner, count_answered, database_now, poll_outcome, status_label
from psycopg2.extras import RealDictCursor

from control.capabilities import capabilities_for_make
from control.connection_test import check_connection
from control.dispatcher import execute_control
from control.discovery import discover_lan
from control.tune_service import Busy, NotFound, PgTuneStore, TuneManager
from control.bitaxe import BitaxeControlAdapter
from utils.device_errors import connection_error_sentence

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Flask app
app = Flask(__name__)

# Database Configuration
POSTGRES_DB = config('POSTGRES_DB', default='minersentinel')
POSTGRES_USER = config('POSTGRES_USER', default='minersentinel')
POSTGRES_PASSWORD = config('POSTGRES_PASSWORD', default='changeme')
POSTGRES_HOST = config('POSTGRES_HOST', default='postgres')
POSTGRES_PORT = config('POSTGRES_PORT', default='5432')

# Build DATABASE_URL from components
DATABASE_URL = f'postgresql://{POSTGRES_USER}:{POSTGRES_PASSWORD}@{POSTGRES_HOST}:{POSTGRES_PORT}/{POSTGRES_DB}'

# Global settings cache (loaded from database)
collector_settings = {
    'polling_interval_minutes': 2,
    'device_check_interval_minutes': 5,
    'pool_type': 'ckpool',
    'ckpool_address': '',
    'ckpool_url': 'https://eusolo.ckpool.org',
    'publicpool_address': '',
    'publicpool_url': 'http://localhost:3334',
    'btcpowlab_address': '',
    'btcpowlab_url': 'https://btcpowlab-pool.com/public/v1',
    'parasite_address': '',
    'parasite_url': 'https://parasite.space/api',
    'telegram_enabled': False,
    'telegram_bot_token': '',
    'telegram_chat_id': '',
    'discord_enabled': False,
    'discord_webhook_url': '',
    'ntfy_enabled': False,
    'ntfy_url': '',
    'ntfy_token': '',
    'gotify_enabled': False,
    'gotify_url': '',
    'gotify_token': '',
    'webhook_enabled': False,
    'webhook_url': '',
    'quiet_hours_enabled': False,
    'quiet_hours_start': '22:00',
    'quiet_hours_end': '07:00',
    'alert_repeat_minutes': 60,
    'metrics_retention_days': 90,
    'alert_retention_days': 0,
    'firmware_check_enabled': True,
}

# Runtime collector health (honest status for Settings / Overview)
collection_health = {
    'last_success_at': None,
    'last_error': None,
    'last_error_at': None,
    'last_cycle_at': None,
    'last_cycle_ok': None,
    'devices_total': None,
    'devices_answered': None,
}

# Initialize collectors (will load devices from database)
bitaxe_collector = BitAxeCollector(DATABASE_URL)
avalon_collector = AvalonCollector(DATABASE_URL)
mujina_collector = MujinaCollector(DATABASE_URL)
nmaxe_collector = NMAxeCollector(DATABASE_URL)
nerdnos_collector = NerdNOSCollector(DATABASE_URL)

# Scheduler
scheduler = BackgroundScheduler()

tune_manager = TuneManager(PgTuneStore(DATABASE_URL))
# A restart in the middle of a tuning step would spoil it
bitaxe_collector.tuning_active = lambda device_id: tune_manager.busy('bitaxe', device_id)
avalon_collector.tuning_active = lambda device_id: tune_manager.busy('avalon', device_id)


def _alert_preferences_from_settings(settings: dict) -> dict:
    return {
        'quiet_hours_enabled': bool(settings.get('quiet_hours_enabled', False)),
        'quiet_hours_start': settings.get('quiet_hours_start') or '22:00',
        'quiet_hours_end': settings.get('quiet_hours_end') or '07:00',
        'alert_repeat_minutes': int(settings.get('alert_repeat_minutes') or 60),
    }


def _apply_preferences_to_collectors(prefs: dict) -> None:
    bitaxe_collector.update_alert_preferences(prefs)
    avalon_collector.update_alert_preferences(prefs)
    mujina_collector.update_alert_preferences(prefs)
    nmaxe_collector.update_alert_preferences(prefs)
    nerdnos_collector.update_alert_preferences(prefs)


def load_settings_from_database():
    """Load collector settings from the database."""
    global collector_settings
    try:
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute("""
            SELECT polling_interval_minutes, device_check_interval_minutes,
                   pool_type, ckpool_address, ckpool_url,
                   publicpool_address, publicpool_url,
                   btcpowlab_address, btcpowlab_url,
                   parasite_address, parasite_url,
                   telegram_enabled, telegram_bot_token, telegram_chat_id,
                   discord_enabled, discord_webhook_url,
                   ntfy_enabled, ntfy_url, ntfy_token,
                   gotify_enabled, gotify_url, gotify_token,
                   webhook_enabled, webhook_url,
                   notification_rules,
                   quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
                   alert_repeat_minutes,
                   metrics_retention_days, alert_retention_days,
                   firmware_check_enabled
            FROM collector_settings
            WHERE id = 1
        """)
        row = cursor.fetchone()

        if row:
            collector_settings = dict(row)
            logger.info(f"Loaded settings from database: polling={collector_settings['polling_interval_minutes']}min, "
                       f"device_check={collector_settings['device_check_interval_minutes']}min, "
                       f"pool_type={collector_settings.get('pool_type', 'ckpool')}")

            # Update telegram settings in collectors
            telegram_enabled = collector_settings.get('telegram_enabled', False)
            telegram_bot_token = collector_settings.get('telegram_bot_token', '')
            telegram_chat_id = collector_settings.get('telegram_chat_id', '')

            bitaxe_collector.update_telegram_settings(telegram_enabled, telegram_bot_token, telegram_chat_id)
            avalon_collector.update_telegram_settings(telegram_enabled, telegram_bot_token, telegram_chat_id)
            mujina_collector.update_telegram_settings(telegram_enabled, telegram_bot_token, telegram_chat_id)
            nmaxe_collector.update_telegram_settings(telegram_enabled, telegram_bot_token, telegram_chat_id)
            nerdnos_collector.update_telegram_settings(telegram_enabled, telegram_bot_token, telegram_chat_id)

            logger.info(f"Telegram notifications: {'enabled' if telegram_enabled else 'disabled'}")

            # Update Discord settings in collectors
            discord_enabled = collector_settings.get('discord_enabled', False)
            discord_webhook_url = collector_settings.get('discord_webhook_url', '')

            bitaxe_collector.update_discord_settings(discord_enabled, discord_webhook_url)
            avalon_collector.update_discord_settings(discord_enabled, discord_webhook_url)
            mujina_collector.update_discord_settings(discord_enabled, discord_webhook_url)
            nmaxe_collector.update_discord_settings(discord_enabled, discord_webhook_url)
            nerdnos_collector.update_discord_settings(discord_enabled, discord_webhook_url)

            logger.info(f"Discord notifications: {'enabled' if discord_enabled else 'disabled'}")

            # ntfy / Gotify / generic webhook
            bitaxe_collector.update_push_settings(collector_settings)
            avalon_collector.update_push_settings(collector_settings)
            mujina_collector.update_push_settings(collector_settings)
            nmaxe_collector.update_push_settings(collector_settings)
            nerdnos_collector.update_push_settings(collector_settings)
            push = push_notifier_from_settings(collector_settings)
            logger.info(f"Push notifications: {'enabled' if push.enabled else 'disabled'}")

            # Per-event alert rules (toggles + thresholds)
            rules = collector_settings.get('notification_rules') or {}
            bitaxe_collector.update_notification_rules(rules)
            avalon_collector.update_notification_rules(rules)
            mujina_collector.update_notification_rules(rules)
            nmaxe_collector.update_notification_rules(rules)
            nerdnos_collector.update_notification_rules(rules)

            prefs = _alert_preferences_from_settings(collector_settings)
            _apply_preferences_to_collectors(prefs)
        else:
            logger.warning("No settings found in database, using defaults")

        cursor.close()
        conn.close()
        return collector_settings
    except Exception as e:
        # Older DBs may not have push/retention columns yet — fall back without them
        logger.error(f"Error loading settings from database: {e}", exc_info=True)
        return collector_settings


def load_active_devices():
    """Load active devices from unified devices table and dispatch by make."""
    try:
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        by_make = {
            'bitaxe': [],
            'avalon': [],
            'avalon_mujina': [],
            'nmaxe': [],
            'nerdnos': [],
        }

        cursor.execute("""
            SELECT device_id, name AS device_name, ip_address, make, protocol, port
            FROM devices
            WHERE is_active = TRUE
        """)
        for row in cursor.fetchall():
            entry = {
                'device_id': row['device_id'],
                'device_name': row['device_name'],
                'ip_address': row['ip_address'],
                'port': row.get('port'),
            }
            make = row['make']
            if make == 'avalon' and row['protocol'] == PROTOCOL_MUJINA:
                by_make['avalon_mujina'].append(entry)
            elif make in by_make:
                by_make[make].append(entry)
            else:
                logger.warning(f"No collector for make={make} device={row['device_id']} — skipped")

        logger.info(
            "Loaded devices: "
            f"bitaxe={len(by_make['bitaxe'])} avalon={len(by_make['avalon'])} "
            f"avalon_mujina={len(by_make['avalon_mujina'])} "
            f"nmaxe={len(by_make['nmaxe'])} nerdnos={len(by_make['nerdnos'])}"
        )

        bitaxe_collector.update_devices(by_make['bitaxe'])
        avalon_collector.update_devices(by_make['avalon'])
        mujina_collector.update_devices(by_make['avalon_mujina'])
        nmaxe_collector.update_devices(by_make['nmaxe'])
        nerdnos_collector.update_devices(by_make['nerdnos'])

        cursor.close()
        conn.close()

        return by_make
    except Exception as e:
        logger.error(f"Error loading devices from database: {e}", exc_info=True)
        return {'bitaxe': [], 'avalon': [], 'avalon_mujina': [], 'nmaxe': [], 'nerdnos': []}



def poll_all_sources():
    """Poll all data sources and store in database."""
    global collection_health
    logger.info("Starting data collection cycle")
    cycle_errors = []
    cycle_started = datetime.utcnow()
    readings_since = datetime.now(timezone.utc)

    # Reload settings from database (in case they changed)
    load_settings_from_database()

    # Reload devices from database before each collection
    load_active_devices()
    devices_since = database_now(DATABASE_URL)

    try:
        logger.info("Polling Bitaxe devices...")
        bitaxe_collector.collect_all_devices()
        logger.info("Bitaxe polling completed")
    except Exception as e:
        logger.error(f"Error polling Bitaxe devices: {e}", exc_info=True)
        cycle_errors.append(f"bitaxe: {e}")

    try:
        logger.info("Polling Avalon devices...")
        avalon_collector.collect_all_devices()
        logger.info("Avalon polling completed")
    except Exception as e:
        logger.error(f"Error polling Avalon devices: {e}", exc_info=True)
        cycle_errors.append(f"avalon: {e}")

    try:
        logger.info("Polling Avalon devices with Mujina firmware...")
        mujina_collector.collect_all_devices()
        logger.info("Mujina polling completed")
    except Exception as e:
        logger.error(f"Error polling Mujina devices: {e}", exc_info=True)
        cycle_errors.append(f"avalon (mujina): {e}")

    try:
        logger.info("Polling NMAxe devices...")
        nmaxe_collector.collect_all_devices()
        logger.info("NMAxe polling completed")
    except Exception as e:
        logger.error(f"Error polling NMAxe devices: {e}", exc_info=True)
        cycle_errors.append(f"nmaxe: {e}")

    try:
        logger.info("Polling NerdNOS devices...")
        nerdnos_collector.collect_all_devices()
        logger.info("NerdNOS polling completed")
    except Exception as e:
        logger.error(f"Error polling NerdNOS devices: {e}", exc_info=True)
        cycle_errors.append(f"nerdnos: {e}")

    # Poll pool statistics based on pool_type setting
    pool_type = collector_settings.get('pool_type', 'ckpool')
    pool_configured = False
    pool_failed = False
    pool_error = ''

    try:
        if pool_type == 'btcpowlab':
            btcpowlab_address = collector_settings.get('btcpowlab_address', '')
            if btcpowlab_address:
                pool_configured = True
                logger.info(f"Polling BTC PoW Lab statistics for address: {btcpowlab_address[:10]}...")
                conn = psycopg2.connect(DATABASE_URL)
                collect_btcpowlab_data(
                    conn,
                    btcpowlab_address,
                    collector_settings.get(
                        'btcpowlab_url',
                        'https://btcpowlab-pool.com/public/v1',
                    ),
                )
                conn.close()
                logger.info("BTC PoW Lab polling completed")
            else:
                logger.info("Skipping BTC PoW Lab polling - no address configured")
        elif pool_type == 'parasite':
            parasite_address = collector_settings.get('parasite_address', '')
            if parasite_address:
                pool_configured = True
                logger.info(f"Polling Parasite statistics for address: {parasite_address[:10]}...")
                conn = psycopg2.connect(DATABASE_URL)
                collect_parasite_data(
                    conn,
                    parasite_address,
                    collector_settings.get(
                        'parasite_url',
                        'https://parasite.space/api',
                    ),
                )
                conn.close()
                logger.info("Parasite polling completed")
            else:
                logger.info("Skipping Parasite polling - no address configured")
        elif pool_type == 'publicpool':
            publicpool_address = collector_settings.get('publicpool_address', '')
            if publicpool_address:
                pool_configured = True
                logger.info(f"Polling PublicPool statistics for address: {publicpool_address[:10]}...")
                conn = psycopg2.connect(DATABASE_URL)
                collect_publicpool_data(
                    conn,
                    publicpool_address,
                    collector_settings.get('publicpool_url', 'http://localhost:3334')
                )
                conn.close()
                logger.info("PublicPool polling completed")
            else:
                logger.info("Skipping PublicPool polling - no address configured")
        else:
            ckpool_address = collector_settings.get('ckpool_address', '')
            if ckpool_address:
                pool_configured = True
                logger.info(f"Polling CKPool statistics for address: {ckpool_address[:10]}...")
                conn = psycopg2.connect(DATABASE_URL)
                collect_ckpool_data(conn, ckpool_address, collector_settings.get('ckpool_url', 'https://eusolo.ckpool.org'))
                conn.close()
                logger.info("CKPool polling completed")
            else:
                logger.info("Skipping CKPool polling - no address configured")
    except Exception as e:
        logger.error(f"Error polling pool ({pool_type}): {e}", exc_info=True)
        pool_failed = True
        pool_error = str(e)
        cycle_errors.append(f"pool: {e}")

    prefs = _alert_preferences_from_settings(collector_settings)
    tg = bitaxe_collector.telegram_notifier
    dc = bitaxe_collector.discord_notifier
    push = bitaxe_collector.push_notifier
    rules = bitaxe_collector.notification_rules

    check_block_events(
        database_url=DATABASE_URL,
        since=readings_since,
        telegram=tg,
        discord=dc,
        push=push,
        rules=rules,
        preferences=prefs,
    )

    if pool_configured:
        check_pool_staleness(
            database_url=DATABASE_URL,
            telegram=tg,
            discord=dc,
            push=push,
            rules=rules,
            preferences=prefs,
            pool_type=pool_type,
            force_failure=pool_failed,
            error_message=pool_error,
        )

    total, answered = count_answered(DATABASE_URL, devices_since)
    collection_health['devices_total'] = total
    collection_health['devices_answered'] = answered

    cycle_ok = len(cycle_errors) == 0
    collection_health['last_cycle_at'] = cycle_started.isoformat() + 'Z'
    collection_health['last_cycle_ok'] = cycle_ok
    if cycle_ok:
        if not (total and answered == 0):
            collection_health['last_success_at'] = datetime.utcnow().isoformat() + 'Z'
        collection_health['last_error'] = None
        resolve_open_alerts(DATABASE_URL, 'collector_down')
    else:
        err_msg = '; '.join(cycle_errors)[:500]
        collection_health['last_error'] = err_msg
        collection_health['last_error_at'] = datetime.utcnow().isoformat() + 'Z'
        emit_alert(
            database_url=DATABASE_URL,
            event_key='collector_down',
            method_name='send_collector_down_alert',
            telegram=tg,
            discord=dc,
            push=push,
            rules=rules,
            args=(err_msg,),
            message=f'Collector cycle failed: {err_msg}',
            payload={'errors': cycle_errors},
            preferences=prefs,
        )

    logger.info("Data collection cycle completed")
    return {
        'outcome': poll_outcome(total, answered, cycle_errors),
        'devices_total': total,
        'devices_answered': answered,
        'error': collection_health['last_error'],
    }


poll_runner = PollRunner(poll_all_sources)


def prune_old_data():
    """Delete old metrics (and optionally alerts) per retention settings."""
    load_settings_from_database()
    metrics_days = int(collector_settings.get('metrics_retention_days') or 0)
    alert_days = int(collector_settings.get('alert_retention_days') or 0)
    deleted = {'mining': 0, 'hardware': 0, 'system': 0, 'pool': 0, 'alerts': 0}

    try:
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor()
        if metrics_days > 0:
            cutoff = datetime.utcnow() - timedelta(days=metrics_days)
            for table, key in (
                ('device_mining_stats', 'mining'),
                ('device_hardware_stats', 'hardware'),
                ('device_system_info', 'system'),
                ('pool_stats', 'pool'),
            ):
                cursor.execute(
                    f"DELETE FROM {table} WHERE recorded_at < %s",
                    (cutoff,),
                )
                deleted[key] = cursor.rowcount
        if alert_days > 0:
            alert_cutoff = datetime.utcnow() - timedelta(days=alert_days)
            # Keep open (unresolved) alerts; prune old resolved/acked noise
            cursor.execute(
                """
                DELETE FROM alert_events
                WHERE created_at < %s
                  AND resolved_at IS NOT NULL
                """,
                (alert_cutoff,),
            )
            deleted['alerts'] = cursor.rowcount
        conn.commit()
        cursor.close()
        conn.close()
        if any(deleted.values()):
            logger.info(f"Retention prune deleted: {deleted}")
        return deleted
    except Exception as e:
        logger.error(f"Retention prune failed: {e}", exc_info=True)
        return deleted


def check_firmware_releases():
    """Refresh cached upstream firmware releases when the cache is older than 12 hours."""
    load_settings_from_database()
    if not collector_settings.get('firmware_check_enabled', True):
        return
    refresh_firmware_releases(DATABASE_URL)


def send_weekly_summary():
    load_settings_from_database()
    send_weekly_summary_if_due(
        DATABASE_URL,
        rules=bitaxe_collector.notification_rules,
        preferences=_alert_preferences_from_settings(collector_settings),
        telegram=bitaxe_collector.telegram_notifier,
        discord=bitaxe_collector.discord_notifier,
        push=bitaxe_collector.push_notifier,
    )


def reschedule_jobs():
    """Reschedule jobs based on current settings from database."""
    global collector_settings

    # Remove existing jobs
    for job in scheduler.get_jobs():
        job.remove()

    polling_interval = collector_settings.get('polling_interval_minutes', 2)
    device_check_interval = collector_settings.get('device_check_interval_minutes', 5)

    # Schedule periodic polling
    scheduler.add_job(
        func=poll_runner.run_scheduled,
        trigger=IntervalTrigger(minutes=polling_interval),
        id='poll_all_sources',
        name='Poll all data sources',
        replace_existing=True
    )

    # Schedule periodic device check (reload devices more frequently)
    scheduler.add_job(
        func=load_active_devices,
        trigger=IntervalTrigger(minutes=device_check_interval),
        id='check_devices',
        name='Check for new devices',
        replace_existing=True
    )

    # Schedule settings reload (check for settings changes every 2 minutes)
    scheduler.add_job(
        func=check_and_apply_settings_changes,
        trigger=IntervalTrigger(minutes=2),
        id='check_settings',
        name='Check for settings changes',
        replace_existing=True
    )

    # Daily retention prune (metrics / optional alert history)
    scheduler.add_job(
        func=prune_old_data,
        trigger=IntervalTrigger(hours=24),
        id='prune_retention',
        name='Prune old metrics and alerts',
        replace_existing=True
    )

    # Hourly tick; the 12 hour cache age is enforced inside the refresh
    scheduler.add_job(
        func=check_firmware_releases,
        trigger=IntervalTrigger(hours=1),
        id='check_firmware',
        name='Check upstream firmware releases',
        next_run_time=datetime.now() + timedelta(seconds=60),
        replace_existing=True
    )

    # Hourly tick; the once-a-week limit is stored in the database
    scheduler.add_job(
        func=send_weekly_summary,
        trigger=IntervalTrigger(hours=1),
        id='weekly_summary',
        name='Send the weekly summary',
        next_run_time=datetime.now() + timedelta(minutes=5),
        replace_existing=True
    )

    logger.info(f"Scheduled jobs: polling every {polling_interval}min, device check every {device_check_interval}min")


def check_and_apply_settings_changes():
    """Check if settings have changed and reschedule if needed."""
    global collector_settings

    old_polling = collector_settings.get('polling_interval_minutes', 2)
    old_device_check = collector_settings.get('device_check_interval_minutes', 5)

    # Reload settings
    load_settings_from_database()

    new_polling = collector_settings.get('polling_interval_minutes', 2)
    new_device_check = collector_settings.get('device_check_interval_minutes', 5)

    # If intervals changed, reschedule jobs
    if old_polling != new_polling or old_device_check != new_device_check:
        logger.info(f"Settings changed: polling {old_polling}->{new_polling}min, device_check {old_device_check}->{new_device_check}min")
        reschedule_jobs()


@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint."""
    return jsonify({
        'status': 'healthy',
        'service': 'data-collection',
        'timestamp': datetime.utcnow().isoformat()
    })


@app.route('/poll', methods=['POST'])
def trigger_poll():
    """Manually trigger a poll cycle in the background."""
    logger.info("Manual poll triggered via API")
    poll_id, already_running = poll_runner.request()
    return jsonify({
        'status': 'accepted',
        'message': 'Poll cycle started',
        'poll_id': poll_id,
        'already_running': already_running,
        'timestamp': datetime.utcnow().isoformat()
    }), 202


@app.route('/status', methods=['GET'])
def status():
    """Get service status and next run time."""
    jobs = scheduler.get_jobs()
    poll_job = next((j for j in jobs if j.id == 'poll_all_sources'), None)
    next_run = poll_job.next_run_time if poll_job else None

    poll_running, last_poll = poll_runner.snapshot()
    progress = {
        'status': status_label(
            collection_health.get('last_cycle_ok'),
            collection_health.get('devices_total'),
            collection_health.get('devices_answered'),
        ),
        'devices_total': collection_health.get('devices_total'),
        'devices_answered': collection_health.get('devices_answered'),
        'poll_running': poll_running,
        'last_poll': last_poll,
    }

    # Get current device counts from database (prefer unified registry)
    try:
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        bitaxe_list = []
        avalon_list = []
        nmaxe_list = []
        nerdnos_list = []
        cursor.execute("""
            SELECT name AS device_name, ip_address, make, port
            FROM devices
            WHERE is_active = TRUE
        """)
        for row in cursor.fetchall():
            entry = {
                'name': row['device_name'],
                'ip': row['ip_address'],
                'port': row.get('port'),
            }
            if row['make'] == 'bitaxe':
                bitaxe_list.append(entry)
            elif row['make'] == 'avalon':
                avalon_list.append(entry)
            elif row['make'] == 'nmaxe':
                nmaxe_list.append(entry)
            elif row['make'] == 'nerdnos':
                nerdnos_list.append(entry)

        cursor.close()
        conn.close()

        return jsonify({
            **progress,
            'reachable': True,
            'polling_interval_minutes': collector_settings.get('polling_interval_minutes', 2),
            'device_check_interval_minutes': collector_settings.get('device_check_interval_minutes', 5),
            'ckpool_address': collector_settings.get('ckpool_address', ''),
            'ckpool_url': collector_settings.get('ckpool_url', 'https://eusolo.ckpool.org'),
            'next_run': next_run.isoformat() if next_run else None,
            'last_success_at': collection_health.get('last_success_at'),
            'last_error': collection_health.get('last_error'),
            'last_error_at': collection_health.get('last_error_at'),
            'last_cycle_at': collection_health.get('last_cycle_at'),
            'last_cycle_ok': collection_health.get('last_cycle_ok'),
            'bitaxe_devices_count': len(bitaxe_list),
            'avalon_devices_count': len(avalon_list),
            'nmaxe_devices_count': len(nmaxe_list),
            'nerdnos_devices_count': len(nerdnos_list),
            'bitaxe_devices': bitaxe_list,
            'avalon_devices': avalon_list,
            'nmaxe_devices': nmaxe_list,
            'nerdnos_devices': nerdnos_list,
        })
    except Exception as e:
        logger.error(f"Error getting status: {e}", exc_info=True)
        return jsonify({
            **progress,
            'reachable': True,
            'polling_interval_minutes': collector_settings.get('polling_interval_minutes', 2),
            'next_run': next_run.isoformat() if next_run else None,
            'last_success_at': collection_health.get('last_success_at'),
            'last_error': collection_health.get('last_error') or str(e),
            'last_error_at': collection_health.get('last_error_at'),
            'last_cycle_at': collection_health.get('last_cycle_at'),
            'last_cycle_ok': collection_health.get('last_cycle_ok'),
            'error': 'Could not fetch device information'
        })


@app.route('/settings/reload', methods=['POST'])
def reload_settings():
    """Manually reload settings from database and reschedule jobs."""
    logger.info("Manual settings reload triggered via API")
    load_settings_from_database()
    reschedule_jobs()
    return jsonify({
        'status': 'success',
        'message': 'Settings reloaded and jobs rescheduled',
        'settings': collector_settings,
        'timestamp': datetime.utcnow().isoformat()
    })


def _lookup_device(make: str, device_id: str):
    """Fetch active device connection info from unified devices table."""
    conn = psycopg2.connect(DATABASE_URL)
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT id, make, device_id, name, ip_address, port, protocol, is_active, error_message, last_seen_at
            FROM devices
            WHERE make = %s AND device_id = %s
            LIMIT 1
            """,
            (make, device_id),
        )
        row = cursor.fetchone()
        cursor.close()
        return dict(row) if row else None
    finally:
        conn.close()


@app.route('/control/capabilities', methods=['GET'])
def control_capabilities():
    """Return capability map for a make (or all makes)."""
    make = (request.args.get('make') or '').strip().lower()
    if make:
        return jsonify({'make': make, 'capabilities': capabilities_for_make(make)})
    from control.capabilities import CAPABILITIES_BY_MAKE
    return jsonify({'capabilities': CAPABILITIES_BY_MAKE})


@app.route('/control', methods=['POST'])
def control_device():
    """
    Execute a remote device control action.

    Body: { make, device_id, action, params? }
    LAN credentials stay in this service; backend proxies here.
    """
    body = request.get_json(silent=True) or {}
    make = (body.get('make') or '').strip().lower()
    device_id = (body.get('device_id') or '').strip()
    action = (body.get('action') or '').strip().lower()
    params = body.get('params') if isinstance(body.get('params'), dict) else {}

    if not make or not device_id or not action:
        return jsonify({'ok': False, 'error': 'make, device_id, and action are required'}), 400

    try:
        device = _lookup_device(make, device_id)
    except Exception as e:
        logger.error('Control device lookup failed: %s', e, exc_info=True)
        return jsonify({'ok': False, 'error': 'Device lookup failed'}), 500

    if not device:
        return jsonify({'ok': False, 'error': 'Device not found'}), 404
    if not device.get('is_active'):
        return jsonify({'ok': False, 'error': 'Device is inactive'}), 400

    try:
        refusal = tune_manager.refusal(make, device_id, action)
        if refusal:
            return jsonify({'ok': False, 'error': refusal}), 409
        result = execute_control(
            make=make,
            ip_address=device['ip_address'],
            port=device.get('port'),
            protocol=device.get('protocol'),
            action=action,
            params=params,
        )
        tune_manager.manual_change(make, device_id, action)
        result['device_id'] = device_id
        result['device_name'] = device.get('name')
        result['ok'] = True
        logger.info(
            'Control success make=%s device=%s action=%s',
            make, device_id, action,
        )
        return jsonify(result)
    except ValueError as e:
        return jsonify({'ok': False, 'error': str(e)}), 400
    except Exception as e:
        logger.error(
            'Control failed make=%s device=%s action=%s: %s',
            make, device_id, action, e, exc_info=True,
        )
        message = connection_error_sentence(e, device['ip_address'], device.get('port')) or str(e)
        return jsonify({'ok': False, 'error': message, 'action': action}), 502


@app.route('/control/limits', methods=['GET'])
def control_limits():
    """Frequency and voltage limits the device reports (AxeOS /api/system/asic)."""
    make = (request.args.get('make') or '').strip().lower()
    device_id = (request.args.get('device_id') or '').strip()
    if make not in ('bitaxe', 'nmaxe'):
        return jsonify({'ok': False, 'error': f'No limits for make "{make}"'}), 400
    device, err = _active_device(make, device_id)
    if err:
        return err
    try:
        limits = BitaxeControlAdapter(device['ip_address'], device.get('port')).get_limits()
    except Exception as e:
        logger.warning('Limits read failed make=%s device=%s: %s', make, device_id, e)
        message = connection_error_sentence(e, device['ip_address'], device.get('port')) or str(e)
        return jsonify({'ok': False, 'error': f'Could not read the device limits: {message}'}), 502
    return jsonify({'ok': True, 'limits': limits})


def _active_device(make: str, device_id: str):
    if not make or not device_id:
        return None, (jsonify({'ok': False, 'error': 'make and device_id are required'}), 400)
    try:
        device = _lookup_device(make, device_id)
    except Exception as e:
        logger.error('Device lookup failed: %s', e, exc_info=True)
        return None, (jsonify({'ok': False, 'error': 'Device lookup failed'}), 500)
    if not device:
        return None, (jsonify({'ok': False, 'error': 'Device not found'}), 404)
    if not device.get('is_active'):
        return None, (jsonify({'ok': False, 'error': 'Device is inactive'}), 400)
    return device, None


@app.route('/diagnostics', methods=['GET'])
def diagnostics():
    make = (request.args.get('make') or '').strip().lower()
    device_id = (request.args.get('device_id') or '').strip()
    try:
        device = _lookup_device(make, device_id)
        if not device:
            return jsonify({'ok': False, 'error': 'Device not found'}), 404
        text = device_diagnostics(
            DATABASE_URL, device, collection_health, collector_settings, request.args.get('app_version'),
        )
    except Exception as e:
        logger.error('Diagnostics failed make=%s device=%s: %s', make, device_id, e, exc_info=True)
        return jsonify({'ok': False, 'error': 'Could not build the diagnostics'}), 500
    return jsonify({'ok': True, 'text': text})


def _tune_args():
    body = request.get_json(silent=True) or {}
    src = body if body else request.args
    return (src.get('make') or '').strip().lower(), (src.get('device_id') or '').strip(), body


@app.route('/tune/start', methods=['POST'])
def tune_start():
    make, device_id, body = _tune_args()
    device, err = _active_device(make, device_id)
    if err:
        return err
    if not capabilities_for_make(make, device.get('protocol')).get('autotune'):
        return jsonify({'ok': False, 'error': 'Auto-tune is not supported for this miner'}), 400
    try:
        out = tune_manager.start(
            device, body.get('goal'),
            body.get('limits') if isinstance(body.get('limits'), dict) else None,
            body.get('timing') if isinstance(body.get('timing'), dict) else None,
        )
    except Busy as e:
        return jsonify({'ok': False, 'error': str(e)}), 409
    except ValueError as e:
        return jsonify({'ok': False, 'error': str(e)}), 400
    except Exception as e:
        logger.error('Tune start failed make=%s device=%s: %s', make, device_id, e, exc_info=True)
        message = connection_error_sentence(e) or str(e)
        return jsonify({'ok': False, 'error': f'Could not start auto-tune: {message}'}), 502
    return jsonify({'ok': True, **out})


@app.route('/tune/status', methods=['GET'])
def tune_status():
    make, device_id, _ = _tune_args()
    if not make or not device_id:
        return jsonify({'ok': False, 'error': 'make and device_id are required'}), 400
    try:
        return jsonify({'ok': True, 'run': tune_manager.status(make, device_id)})
    except Exception as e:
        logger.error('Tune status failed: %s', e, exc_info=True)
        return jsonify({'ok': False, 'error': 'Could not read the auto-tune state'}), 500


@app.route('/tune/cancel', methods=['POST'])
def tune_cancel():
    make, device_id, _ = _tune_args()
    try:
        return jsonify({'ok': True, **tune_manager.cancel(make, device_id)})
    except NotFound as e:
        return jsonify({'ok': False, 'error': str(e)}), 404


@app.route('/tune/revert', methods=['POST'])
def tune_revert():
    make, device_id, _ = _tune_args()
    device, err = _active_device(make, device_id)
    if err:
        return err
    if not capabilities_for_make(make, device.get('protocol')).get('autotune'):
        return jsonify({'ok': False, 'error': 'Auto-tune is not supported for this miner'}), 400
    try:
        return jsonify({'ok': True, **tune_manager.revert(device)})
    except NotFound as e:
        return jsonify({'ok': False, 'error': str(e)}), 404
    except Busy as e:
        return jsonify({'ok': False, 'error': str(e)}), 409
    except Exception as e:
        logger.error('Tune revert failed: %s', e, exc_info=True)
        return jsonify({'ok': False, 'error': connection_error_sentence(e) or str(e)}), 502


@app.route('/test-connection', methods=['POST'])
def test_connection():
    """Body: { make, ip_address, port?, protocol? }"""
    payload, code = check_connection(request.get_json(silent=True) or {})
    return jsonify(payload), code


@app.route('/discover', methods=['POST'])
def discover_devices():
    """
    LAN scan for AxeOS HTTP, Mujina HTTP and cgminer :4028.

    Body (optional): { cidr?, seed_ips? }
    Scans cidr alone if given, else the /24 of every seed IP; seed IPs default to the registered devices.
    """
    body = request.get_json(silent=True) or {}
    raw_cidr = body.get('cidr')
    if raw_cidr is not None and not isinstance(raw_cidr, str):
        return jsonify({'ok': False, 'error': 'cidr must be a string such as 192.168.0.0/24'}), 400
    cidr = (raw_cidr or '').strip() or None
    seed_ips = body.get('seed_ips') if isinstance(body.get('seed_ips'), list) else None

    if not seed_ips and not cidr:
        try:
            conn = psycopg2.connect(DATABASE_URL)
            cursor = conn.cursor()
            cursor.execute('SELECT DISTINCT ip_address FROM devices WHERE is_active = TRUE')
            seed_ips = [r[0] for r in cursor.fetchall() if r[0]]
            cursor.close()
            conn.close()
        except Exception as e:
            logger.warning('Could not load seed IPs for discovery: %s', e)
            return jsonify({'ok': False, 'error': 'Could not load the registered miners; try again or enter a subnet'}), 503

    try:
        found = discover_lan(cidr=cidr, seed_ips=seed_ips)
    except ValueError as e:
        return jsonify({'ok': False, 'error': str(e)}), 400
    except Exception as e:
        logger.error('Discovery failed: %s', e, exc_info=True)
        return jsonify({'ok': False, 'error': str(e)}), 500
    return jsonify({
        'ok': True,
        'count': len(found),
        'devices': found,
        'cidr': cidr,
        'seed_ips': seed_ips,
    })

if __name__ == '__main__':
    logger.info("Starting Data Collection Service")

    # Wait for database to be ready
    logger.info("Waiting for database connection...")
    max_retries = 30
    for i in range(max_retries):
        try:
            conn = psycopg2.connect(DATABASE_URL)
            conn.close()
            logger.info("Database connection established")
            break
        except psycopg2.OperationalError:
            if i < max_retries - 1:
                logger.info(f"Database not ready, retrying in 2 seconds... ({i+1}/{max_retries})")
                time.sleep(2)
            else:
                logger.error("Could not connect to database after maximum retries")
                raise

    # Load settings from database
    logger.info("Loading settings from database...")
    load_settings_from_database()
    polling_interval = collector_settings.get('polling_interval_minutes', 2)
    device_check_interval = collector_settings.get('device_check_interval_minutes', 5)
    logger.info(f"Polling interval: {polling_interval} minutes")
    logger.info(f"Device check interval: {device_check_interval} minutes")

    # Load active devices from database
    logger.info("Loading active devices from database...")
    devices_by_make = load_active_devices()
    logger.info(
        f"Found devices: bitaxe={len(devices_by_make.get('bitaxe', []))} "
        f"avalon={len(devices_by_make.get('avalon', []))} "
        f"avalon_mujina={len(devices_by_make.get('avalon_mujina', []))} "
        f"nmaxe={len(devices_by_make.get('nmaxe', []))} "
        f"nerdnos={len(devices_by_make.get('nerdnos', []))}"
    )

    # A run cut short by a restart must put the miner's settings back first
    tune_manager.recover_in_background()

    # Run initial poll
    logger.info("Running initial data collection...")
    poll_runner.request()

    # Schedule jobs using settings from database
    reschedule_jobs()

    scheduler.start()
    logger.info("Scheduler started")

    # Run Flask app
    try:
        app.run(host='0.0.0.0', port=5000, debug=False)
    except (KeyboardInterrupt, SystemExit):
        logger.info("Shutting down scheduler...")
        scheduler.shutdown()


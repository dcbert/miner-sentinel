"""Cache of the latest upstream firmware release per family (GitHub, unauthenticated)."""
import logging
from datetime import datetime, timedelta, timezone

import psycopg2
import requests

logger = logging.getLogger(__name__)

FEEDS = {
    'bitaxe': 'bitaxeorg/ESP-Miner',
    'nerdqaxe': 'shufps/ESP-Miner-NerdQAxePlus',
}
CACHE_MAX_AGE = timedelta(hours=12)
REQUEST_TIMEOUT_SECONDS = 10


def fetch_latest_release(repo, session=requests):
    """Return (version, url, published_at) of the latest published release."""
    response = session.get(
        f'https://api.github.com/repos/{repo}/releases/latest',
        headers={'Accept': 'application/vnd.github+json'},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    data = response.json()
    published = data.get('published_at')
    return (
        data['tag_name'],
        data.get('html_url') or f'https://github.com/{repo}/releases',
        datetime.fromisoformat(published.replace('Z', '+00:00')) if published else None,
    )


def refresh_firmware_releases(database_url, now=None, session=requests):
    """Refresh every family whose cache is older than 12 hours; a failed check keeps the last good release."""
    now = now or datetime.now(timezone.utc)
    conn = psycopg2.connect(database_url)
    try:
        cursor = conn.cursor()
        for family, repo in FEEDS.items():
            cursor.execute('SELECT checked_at FROM firmware_releases WHERE family = %s', (family,))
            row = cursor.fetchone()
            if row and row[0] and now - row[0] < CACHE_MAX_AGE:
                continue
            try:
                version, url, published = fetch_latest_release(repo, session)
            except Exception as exc:
                logger.warning("Firmware check for %s failed: %s", family, exc)
                cursor.execute(
                    """
                    INSERT INTO firmware_releases (family, checked_at, error)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (family) DO UPDATE
                    SET checked_at = EXCLUDED.checked_at, error = EXCLUDED.error
                    """,
                    (family, now, str(exc)[:500]),
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO firmware_releases
                        (family, latest_version, release_url, published_at, checked_at, last_success_at, error)
                    VALUES (%s, %s, %s, %s, %s, %s, NULL)
                    ON CONFLICT (family) DO UPDATE
                    SET latest_version = EXCLUDED.latest_version, release_url = EXCLUDED.release_url,
                        published_at = EXCLUDED.published_at, checked_at = EXCLUDED.checked_at,
                        last_success_at = EXCLUDED.last_success_at, error = NULL
                    """,
                    (family, version, url, published, now, now),
                )
            conn.commit()
    finally:
        conn.close()

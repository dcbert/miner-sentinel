from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest
import requests

from collectors.firmware_releases import FEEDS, fetch_latest_release, refresh_firmware_releases

NOW = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)

RELEASE = {
    'tag_name': 'v2.15.5',
    'html_url': 'https://github.com/bitaxeorg/ESP-Miner/releases/tag/v2.15.5',
    'published_at': '2026-12-10T08:30:00Z',
}


def _session(payload=None, error=None):
    session = MagicMock()
    if error:
        session.get.side_effect = error
    else:
        response = MagicMock()
        response.json.return_value = payload
        session.get.return_value = response
    return session


def _db(cached):
    """Fake connection; cached maps family -> checked_at."""
    cursor = MagicMock()
    state = {}

    def execute(sql, params=None):
        if sql.lstrip().startswith('SELECT'):
            state['row'] = (cached[params[0]],) if params[0] in cached else None

    cursor.execute.side_effect = execute
    cursor.fetchone.side_effect = lambda: state.get('row')
    conn = MagicMock()
    conn.cursor.return_value = cursor
    return conn, cursor


def _writes(cursor):
    return [c.args for c in cursor.execute.call_args_list if 'INSERT' in c.args[0]]


def test_fetch_latest_release_parses_github_payload():
    version, url, published = fetch_latest_release('bitaxeorg/ESP-Miner', _session(RELEASE))
    assert version == 'v2.15.5'
    assert url.endswith('/v2.15.5')
    assert published == datetime(2026, 12, 10, 8, 30, tzinfo=timezone.utc)


def test_fetch_uses_timeout_and_unauthenticated_request():
    session = _session(RELEASE)
    fetch_latest_release('bitaxeorg/ESP-Miner', session)
    kwargs = session.get.call_args.kwargs
    assert kwargs['timeout'] > 0
    assert 'Authorization' not in kwargs['headers']


def test_refresh_fetches_every_family_when_cache_empty():
    conn, cursor = _db({})
    session = _session(RELEASE)
    with patch('collectors.firmware_releases.psycopg2.connect', return_value=conn):
        refresh_firmware_releases('postgresql://unused', now=NOW, session=session)
    assert session.get.call_count == len(FEEDS)
    writes = _writes(cursor)
    assert len(writes) == len(FEEDS)
    assert all(w[1][1] == 'v2.15.5' for w in writes)


def test_refresh_skips_fresh_cache():
    fresh = NOW - timedelta(hours=11)
    conn, cursor = _db({family: fresh for family in FEEDS})
    session = _session(RELEASE)
    with patch('collectors.firmware_releases.psycopg2.connect', return_value=conn):
        refresh_firmware_releases('postgresql://unused', now=NOW, session=session)
    session.get.assert_not_called()
    assert _writes(cursor) == []


def test_refresh_rechecks_stale_cache():
    stale = NOW - timedelta(hours=13)
    conn, cursor = _db({family: stale for family in FEEDS})
    session = _session(RELEASE)
    with patch('collectors.firmware_releases.psycopg2.connect', return_value=conn):
        refresh_firmware_releases('postgresql://unused', now=NOW, session=session)
    assert session.get.call_count == len(FEEDS)


def test_failure_records_error_without_touching_last_release():
    conn, cursor = _db({})
    session = _session(error=requests.ConnectionError('no route'))
    with patch('collectors.firmware_releases.psycopg2.connect', return_value=conn):
        refresh_firmware_releases('postgresql://unused', now=NOW, session=session)
    writes = _writes(cursor)
    assert len(writes) == len(FEEDS)
    sql, params = writes[0]
    assert 'latest_version' not in sql.split('ON CONFLICT')[0]
    assert 'no route' in params[2]
    conn.close.assert_called_once()

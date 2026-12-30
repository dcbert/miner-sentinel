"""Which pool a stratum address belongs to."""
from __future__ import annotations

from urllib.parse import urlsplit

POOL_HOST_HINTS = {
    'ckpool': ('ckpool', 'solo.ckpool', 'eusolo'),
    'publicpool': ('public-pool', 'publicpool'),
    'btcpowlab': ('btcpowlab',),
    'parasite': ('parasite',),
}


def stratum_host(url: str) -> str:
    if not url:
        return ''
    try:
        return urlsplit('//' + url.strip().split('://', 1)[-1]).hostname or ''
    except ValueError:
        return ''


def _pool_type_from_host(host: str) -> str | None:
    for pool_type, keys in POOL_HOST_HINTS.items():
        if any(k in host for k in keys):
            return pool_type
    return None


def stratum_matches_pool(url: str, pool_type: str, pool_url: str) -> bool | None:
    """Whether the stratum host belongs to the selected pool; None when it cannot be told."""
    host = stratum_host(url)
    if not host:
        return None
    pool_host = stratum_host(pool_url)
    if pool_host and (host == pool_host or host.endswith(f'.{pool_host}')):
        return True
    host_type = _pool_type_from_host(host)
    if host_type:
        return host_type == pool_type
    # A self-hosted pool can serve its API and stratum on unrelated hosts,
    # so a mismatch only means something for a well-known pool.
    return False if _pool_type_from_host(pool_host) == pool_type else None

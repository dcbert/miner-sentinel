"""Increases of the lifetime share counters, which start again at 0 when a miner reboots."""
from django.db import connections
from django.db.models import F, Window
from django.db.models.functions import Lead

from .chart_buckets import EpochBucket

SHARE_COUNTERS = ('shares_accepted', 'shares_rejected')


def share_increases(queryset, seconds):
    """
    {bucket start in unix seconds: (accepted, rejected)} of DeviceMiningStats rows.

    The first sample of each device in the queryset has nothing to compare with.
    """
    # Some collectors store 0 when a reply lacks the counter, which is not a reboot
    queryset = queryset.filter(shares_accepted__gt=0)
    # Newest first matches the (device, -recorded_at) index, so the previous sample is the "lead"
    inner = (
        queryset.annotate(
            bucket=EpochBucket('recorded_at', seconds),
            **{
                f'previous_{name}': Window(
                    Lead(name), partition_by=[F('device_id')], order_by=F('recorded_at').desc(),
                )
                for name in SHARE_COUNTERS
            },
        )
        .values('bucket', *SHARE_COUNTERS, *(f'previous_{name}' for name in SHARE_COUNTERS))
        .order_by()
    )
    inner_sql, params = inner.query.sql_with_params()
    sums = ', '.join(
        f'SUM(CASE WHEN previous_{name} IS NULL THEN 0 '
        f'WHEN {name} >= previous_{name} THEN {name} - previous_{name} ELSE {name} END)'
        for name in SHARE_COUNTERS
    )
    with connections[queryset.db].cursor() as cursor:
        cursor.execute(f'SELECT bucket, {sums} FROM ({inner_sql}) samples GROUP BY bucket', params)
        return {int(bucket): (int(accepted), int(rejected)) for bucket, accepted, rejected in cursor.fetchall()}

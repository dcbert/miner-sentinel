"""
Bucketed chart series (average, lowest, highest) for long time ranges.

Aggregation runs in the database, on PostgreSQL and SQLite. Buckets start on UTC boundaries.
"""
from datetime import datetime
from datetime import timezone as dt_timezone

from django.db import connections
from django.db.models import Avg, BigIntegerField, Func, Max, Min
from django.db.models.functions import TruncHour

from .models import CollectorSettings

HOUR = 3600
# Every step divides an hour, so no step crosses a bucket boundary
FLEET_STEP_MINUTES = (10, 12, 15, 20, 30, 60)


def bucket_hours(range_hours):
    """Bucket size for a range, or None when the range is short enough to stay as it is."""
    if range_hours <= 48:
        return None
    if range_hours <= 24 * 14:
        return 1
    if range_hours <= 24 * 45:
        return 4
    return 24


class EpochBucket(Func):
    """Start of the time bucket holding a datetime, in unix seconds."""

    output_field = BigIntegerField()

    def __init__(self, expression, seconds):
        super().__init__(expression, size=int(seconds))

    def as_sql(self, compiler, connection, **extra):
        return super().as_sql(
            compiler, connection,
            template='CAST(FLOOR(EXTRACT(EPOCH FROM %(expressions)s) / %(size)s) AS BIGINT) * %(size)s',
            **extra,
        )

    def as_sqlite(self, compiler, connection, **extra):
        return super().as_sql(
            compiler, connection,
            template="(CAST(strftime('%%%%s', %(expressions)s) AS INTEGER) / %(size)s) * %(size)s",
            **extra,
        )


def _time(epoch):
    return datetime.fromtimestamp(int(epoch), tz=dt_timezone.utc)


def _number(value, digits=2):
    return None if value is None else round(float(value), digits)


def _whole(value):
    return None if value is None else int(round(float(value)))


def _grouped(queryset, hours, *group_by):
    return (
        queryset.annotate(bucket=EpochBucket('recorded_at', hours * HOUR))
        .values('bucket', *group_by)
        .order_by('bucket')
    )


def device_trend(queryset, hours, ranged=(), averaged=(), counters=()):
    """One device: `ranged` fields get min and max, `counters` keep the highest value."""
    aggregates = {}
    for field in ranged:
        aggregates[f'avg_{field}'] = Avg(field)
        aggregates[f'min_{field}'] = Min(field)
        aggregates[f'max_{field}'] = Max(field)
    aggregates.update({f'avg_{field}': Avg(field) for field in averaged})
    aggregates.update({f'last_{field}': Max(field) for field in counters})

    out = []
    for row in _grouped(queryset, hours).annotate(**aggregates):
        point = {'recorded_at': _time(row['bucket'])}
        for field in ranged:
            point[field] = _number(row[f'avg_{field}'])
            point[f'{field}_min'] = _number(row[f'min_{field}'])
            point[f'{field}_max'] = _number(row[f'max_{field}'])
        point.update({field: _whole(row[f'avg_{field}']) for field in averaged})
        point.update({field: row[f'last_{field}'] for field in counters})
        out.append(point)
    return out


def _compact_hashrate(ghs):
    return None if ghs is None else f'{ghs:.2f}G'


def pool_trend(queryset, hours):
    rows = _grouped(queryset, hours, 'pool_type', 'pool_address').annotate(
        avg_1m=Avg('hashrate_1m_ghs'),
        min_1m=Min('hashrate_1m_ghs'),
        max_1m=Max('hashrate_1m_ghs'),
        avg_5m=Avg('hashrate_5m_ghs'),
        avg_1h=Avg('hashrate_1h_ghs'),
        avg_1d=Avg('hashrate_1d_ghs'),
        last_shares=Max('shares'),
        avg_workers=Avg('workers'),
        top_share=Max('best_share'),
    )
    out = []
    for row in rows:
        h1m, h1d = _number(row['avg_1m']), _number(row['avg_1d'])
        out.append({
            'recorded_at': _time(row['bucket']),
            'bucket_hours': hours,
            'hashrate_1m': _compact_hashrate(h1m),
            'hashrate_5m': _compact_hashrate(_number(row['avg_5m'])),
            'hashrate_1hr': _compact_hashrate(_number(row['avg_1h'])),
            'hashrate_1d': _compact_hashrate(h1d),
            'hashrate_1m_ghs': h1m,
            'hashrate_1m_ghs_min': _number(row['min_1m']),
            'hashrate_1m_ghs_max': _number(row['max_1m']),
            'hashrate_1d_ghs': h1d,
            'shares': row['last_shares'],
            'workers': _whole(row['avg_workers']),
            'bestshare': row['top_share'],
            'best_share': row['top_share'],
            'pool_type': row['pool_type'],
            'pool_address': row['pool_address'],
        })
    return out


def _fleet_step_seconds():
    config = CollectorSettings.objects.first()
    interval = config.polling_interval_minutes if config else 2
    wanted = 2 * (interval or 2)
    return 60 * next((m for m in FLEET_STEP_MINUTES if m >= wanted), FLEET_STEP_MINUTES[-1])


def _fleet_series(queryset, hours, columns):
    """
    Fleet series: average each device per time step, combine the devices of each step,
    then take average, min and max of those step values per bucket.

    columns: {name: (model field, 'sum' | 'avg')} for how devices combine.
    """
    inner = (
        queryset.annotate(step=EpochBucket('recorded_at', _fleet_step_seconds()))
        .values('step', 'device_id')
        .annotate(**{f'device_{name}': Avg(field) for name, (field, _) in columns.items()})
        .order_by()
    )
    inner_sql, params = inner.query.sql_with_params()
    per_step = ', '.join(
        f'{combine.upper()}(device_{name}) AS total_{name}' for name, (_, combine) in columns.items()
    )
    per_bucket = ', '.join(
        f'AVG(total_{name}), MIN(total_{name}), MAX(total_{name})' for name in columns
    )
    size = int(hours * HOUR)
    sql = (
        f'SELECT (step / {size}) * {size} AS bucket, {per_bucket} '
        f'FROM (SELECT step, {per_step} FROM ({inner_sql}) per_device GROUP BY step) per_step '
        'GROUP BY 1 ORDER BY 1'
    )
    with connections[queryset.db].cursor() as cursor:
        cursor.execute(sql, params)
        rows = cursor.fetchall()

    out = []
    for bucket, *values in rows:
        point = {'hour': _time(bucket).isoformat()}
        for index, name in enumerate(columns):
            avg, low, high = values[index * 3:index * 3 + 3]
            point[name] = _number(avg)
            point[f'{name}_min'] = _number(low)
            point[f'{name}_max'] = _number(high)
        out.append(point)
    return out


def _hardware_series(queryset, hours):
    return _fleet_series(queryset, hours, {
        'temperature_c': ('temperature_c', 'avg'),
        'power_watts': ('power_watts', 'sum'),
    })


def hourly_hardware(queryset):
    """Short ranges: mean temperature and summed power of the miners that have a value."""
    rows = (
        queryset.annotate(hour=TruncHour('recorded_at'))
        .values('hour', 'device_id')
        .annotate(temperature_c=Avg('temperature_c'), power_watts=Avg('power_watts'))
    )
    hours = {}
    for row in rows:
        temps, powers = hours.setdefault(row['hour'], ([], []))
        if row['temperature_c'] is not None:
            temps.append(row['temperature_c'])
        if row['power_watts'] is not None:
            powers.append(row['power_watts'])
    return [
        {
            'hour': hour.isoformat(),
            'temperature_c': sum(temps) / len(temps) if temps else None,
            'power_watts': sum(powers) if powers else None,
        }
        for hour, (temps, powers) in sorted(hours.items())
    ]


def overview_trends(mining, hardware, range_hours, shares):
    """Keys to merge into the overview `trends`; short ranges keep their hourly series."""
    hours = bucket_hours(range_hours)
    if hours is None:
        return {'bucket_hours': 1}
    hashrate = _fleet_series(mining, hours, {'hashrate_ghs': ('hashrate_ghs', 'sum')})
    for point in hashrate:
        epoch = int(datetime.fromisoformat(point['hour']).timestamp())
        point['shares'] = shares.get(epoch, (0, 0))[0]
    return {
        'bucket_hours': hours,
        'hourly_hashrate': hashrate,
        'hourly_hardware': _hardware_series(hardware, hours),
    }


def energy_trend(hardware, range_hours):
    hours = bucket_hours(range_hours)
    if hours is None:
        return {'bucket_hours': 1}
    return {'bucket_hours': hours, 'power_trend': _hardware_series(hardware, hours)}

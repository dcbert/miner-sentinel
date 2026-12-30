import { useEffect, useRef, useState } from 'react'

import ChartFrame from '@/components/charts/ChartFrame'
import MetricChart from '@/components/charts/MetricChart'
import EmptyState from '@/components/feedback/EmptyState'
import ErrorState from '@/components/feedback/ErrorState'
import PoolCurrent from '@/components/mining/PoolCurrent'
import PoolMiners from '@/components/mining/PoolMiners'
import PoolSamples from '@/components/mining/PoolSamples'
import { Skeleton } from '@/components/ui/skeleton'
import { useIsAdmin } from '@/lib/AuthContext'
import api from '@/lib/api'
import { bucketFields } from '@/lib/chartBuckets'
import { currentRange } from '@/lib/currentRange'
import { unwrapList } from '@/lib/devices'
import { formatHashrate } from '@/lib/formatters'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { toTimeRangeParams } from '@/lib/timeRange'
import useLatestRequest from '@/lib/useLatestRequest'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'

const POOL_NAMES = {
  ckpool: 'CKPool',
  publicpool: 'Public Pool',
  btcpowlab: 'BTC PoW Lab',
  parasite: 'Parasite',
}

const HASHRATE_SERIES = [
  { key: 'hashrate_1m_ghs', name: '1 m hashrate', metric: 'hashrate', type: 'area', format: formatHashrate },
  { key: 'hashrate_1d_ghs', name: '24 h hashrate', metric: 'hashrate', dashed: true, format: formatHashrate },
]

const answer = (request) => request.then((res) => res.data).catch(() => null)

export default function PoolTab() {
  const isAdmin = useIsAdmin()
  const { range } = useTimeRange()
  const startRequest = useLatestRequest()
  const [compare, setCompare] = useState(null)
  const [trend, setTrend] = useState(null)
  const [statistics, setStatistics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)
  const poolInUse = useRef({})

  const load = async ({ background = false, rangeChanged = false } = {}) => {
    const isCurrent = startRequest()
    if (!background) setLoading(true)
    const compareData = await answer(api.get('/api/pool/stratum-compare/'))
    if (!isCurrent()) return
    if (compareData?.selected_pool) {
      const { pool_type, configured_address } = compareData.selected_pool
      poolInUse.current = { pool_type, pool_address: configured_address || undefined }
    }
    const params = { ...toTimeRangeParams(currentRange(range)), ...poolInUse.current }
    const [trendData, statisticsData] = await Promise.all([
      answer(api.get('/api/pool/hashrate_trend/', { params })).then(
        (data) => data ?? answer(api.get('/api/pool/', { params: { ...params, limit: 20000 } })),
      ),
      answer(api.get('/api/pool/statistics/', { params })),
    ])
    if (!isCurrent()) return

    // A failed request keeps what is on screen, unless that belongs to another range
    if (compareData?.selected_pool) {
      setCompare(compareData)
      setUpdatedAt(new Date())
    }
    if (trendData) setTrend(unwrapList(trendData))
    else if (rangeChanged) setTrend(null)
    if (statisticsData) setStatistics(statisticsData)
    else if (rangeChanged) setStatistics(null)
    setLoading(false)
  }

  useEffect(() => {
    load({ rangeChanged: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.key, range.from?.getTime?.(), range.to?.getTime?.(), range.hours, range.days])

  useRefreshOnVisible(() => load({ background: true }), { intervalMs: 120000, updatedAt })

  if (!compare) {
    if (loading) {
      return (
        <div className="space-y-6" aria-busy="true" aria-label="Loading pool data">
          <div className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
            <Skeleton className="h-12 w-full max-w-xl" />
          </div>
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )
    }
    return (
      <ErrorState
        title="Unable to load pool data"
        description="Check that the API is running and try again."
        onRetry={() => load()}
      />
    )
  }

  const { pool_type: poolType, configured_address: configuredAddress, latest } = compare.selected_pool
  const poolName = POOL_NAMES[poolType] || poolType
  const rows = [...(trend || [])].sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at))
  const configured = Boolean(configuredAddress)
  const miners = <PoolMiners miners={compare.devices || []} poolName={configured ? poolName : null} />

  if (!configured && !latest && trend?.length === 0) {
    return (
      <div className="space-y-6">
        <EmptyState
          title="No pool is set up"
          description={
            isAdmin
              ? 'Add your pool address to see what the pool reports about your miners.'
              : 'An admin can add the pool address in Settings.'
          }
          action={isAdmin ? { label: 'Open pool settings', to: '/settings?tab=pool' } : undefined}
        />
        {miners}
      </div>
    )
  }

  const chartData = rows.map((row) => ({
    time: row.recorded_at,
    hashrate_1m_ghs: row.hashrate_1m_ghs ?? null,
    hashrate_1d_ghs: row.hashrate_1d_ghs ?? null,
    ...bucketFields(row, { hashrate_1m_ghs: 'hashrate_1m_ghs' }),
  }))
  const bucketHours = rows[0]?.bucket_hours
  const highest = statistics?.max_hashrate_ghs

  return (
    <div className="space-y-6">
      <PoolCurrent
        poolName={poolName}
        address={configuredAddress || latest?.pool_address}
        configured={configured}
        latest={latest}
        statistics={statistics}
        rangeLabel={range.label.toLowerCase()}
      />

      {!loading && !trend ? (
        <ErrorState
          title="Unable to load the pool history"
          description="Check that the API is running and try again."
          onRetry={() => load()}
        />
      ) : (
        <ChartFrame
          title="Pool hashrate"
          description={highest ? `Highest 1 m value in this range: ${formatHashrate(highest)}` : undefined}
          loading={loading && rows.length === 0}
          empty={!loading && rows.length === 0}
          heightClass="h-[280px] sm:h-[320px]"
        >
          <MetricChart data={chartData} series={HASHRATE_SERIES} rangeHours={range.hours} bucketHours={bucketHours} />
        </ChartFrame>
      )}

      {miners}

      {rows.length > 0 && <PoolSamples samples={rows} bucketHours={bucketHours} rangeKey={`${range.key}-${range.hours}`} />}
    </div>
  )
}

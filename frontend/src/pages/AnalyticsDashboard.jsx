import AssumptionsLine from '@/components/analytics/AssumptionsLine'
import CompareTab from '@/components/analytics/CompareTab'
import EnergyCostTab from '@/components/analytics/EnergyCostTab'
import { formatWhen } from '@/components/analytics/luckText'
import LuckTab from '@/components/analytics/LuckTab'
import PerformanceTab from '@/components/analytics/PerformanceTab'
import { needsNetworkRefresh, resolveAssumptions } from '@/components/analytics/assumptions'
import CollectorBanner from '@/components/feedback/CollectorBanner'
import ErrorState from '@/components/feedback/ErrorState'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import api from '@/lib/api'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { currentRange } from '@/lib/currentRange'
import useLatestRequest from '@/lib/useLatestRequest'
import { useMinersSummary } from '@/lib/useMinersSummary'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { toAnalyticsParams } from '@/lib/timeRange'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const TABS = [
  { value: 'performance', label: 'Performance' },
  { value: 'luck', label: 'Luck' },
  { value: 'energy', label: 'Energy & cost' },
  { value: 'compare', label: 'Compare' },
]

const resolveTab = (value) => (TABS.some((t) => t.value === value) ? value : TABS[0].value)

function AnalyticsSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-11 w-full max-w-sm sm:h-10" />
      <div className="space-y-3">
        <Skeleton className="h-9 w-full max-w-xl" />
        <Skeleton className="h-4 w-full max-w-md" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  )
}

export default function AnalyticsDashboard() {
  const { range } = useTimeRange()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = resolveTab(searchParams.get('tab'))
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const startRequest = useLatestRequest()
  const { summary, loading: summaryLoading, reload: reloadSummary } = useMinersSummary()
  const [collector, setCollector] = useState(null)
  const firstUpdate = useRef(null)

  // Follows every successful analytics load; the summary hook already covers the first one
  useEffect(() => {
    if (!updatedAt) return
    if (firstUpdate.current) reloadSummary()
    else firstUpdate.current = updatedAt
    fetchCollectorStatus().then(setCollector)
  }, [updatedAt, reloadSummary])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.key, range.from?.getTime?.(), range.to?.getTime?.(), range.hours, range.days])

  useRefreshOnVisible(() => load({ background: true }), { intervalMs: 300000, updatedAt })

  const load = async ({ background = false } = {}) => {
    const isCurrent = startRequest()
    const data = await fetchAnalytics(isCurrent, { background })
    if (!data || !needsNetworkRefresh(data.cost_analysis?.network_data)) return
    try {
      await api.post('/api/settings/network-data/refresh/')
    } catch (err) {
      console.error('Error refreshing network data:', err)
      return
    }
    if (isCurrent()) await fetchAnalytics(isCurrent, { background: true })
  }

  const fetchAnalytics = async (isCurrent, { background }) => {
    try {
      const response = await api.get('/api/analytics/detailed/', {
        params: toAnalyticsParams(currentRange(range)),
      })
      if (!isCurrent()) return null
      setAnalytics(response.data)
      setUpdatedAt(new Date())
      setError(null)
      return response.data
    } catch (err) {
      if (!isCurrent()) return null
      console.error('Error fetching analytics:', err)
      if (!background) setError('Failed to load analytics data')
      return null
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }

  if (loading || summaryLoading) {
    return <AnalyticsSkeleton />
  }

  if (error || !analytics) {
    return (
      <ErrorState
        title="Unable to load analytics"
        description={error || 'Could not load analytics data. Check that the API is running and try again.'}
        onRetry={() => {
          setLoading(true)
          load()
        }}
        className="h-96"
      />
    )
  }

  const prediction = analytics.best_difficulty_prediction || {}
  const energy = analytics.energy_analysis || {}
  const cost = analytics.cost_analysis || {}
  const devices = analytics.device_comparison?.devices || []
  const topShares = analytics.historical_best_shares?.top_10 || []
  const assumptions = resolveAssumptions(cost)
  const fleet = summary?.fleet
  const newestSampleAt = summary?.newest_sample_at

  return (
    <div className="space-y-6">
      <CollectorBanner
        reachable={collector?.reachable}
        newestSampleAt={newestSampleAt}
        pollingMinutes={summary?.polling_interval_minutes}
        enabledCount={fleet?.enabled}
      />

      <Tabs
        value={tab}
        onValueChange={(value) => setSearchParams({ tab: value }, { replace: true })}
        className="space-y-6"
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-6 lg:border-b">
          <TabsList className="gap-4 sm:gap-6 lg:w-auto lg:flex-1 lg:border-b-0">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
            ))}
          </TabsList>
          {newestSampleAt && (
            <p className="text-sm text-muted-foreground">Newest reading {formatWhen(newestSampleAt)}</p>
          )}
        </div>

        <TabsContent value="performance">
          <PerformanceTab range={range} refreshKey={updatedAt} />
        </TabsContent>
        <TabsContent value="luck">
          <LuckTab prediction={prediction} topShares={topShares} fleet={fleet} range={range} assumptions={assumptions} />
        </TabsContent>
        <TabsContent value="energy">
          <EnergyCostTab energy={energy} cost={cost} range={range} refreshKey={updatedAt} />
        </TabsContent>
        <TabsContent value="compare">
          <CompareTab devices={devices} temperatureLimit={summary?.temperature_limit_c} />
        </TabsContent>
      </Tabs>

      {(tab === 'luck' || tab === 'energy') && <AssumptionsLine assumptions={assumptions} />}
    </div>
  )
}

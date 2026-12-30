import { ChartsSkeleton, FleetSkeleton } from '@/components/dashboard/DashboardSkeleton'
import { HashratePanel, PeriodPanel, TemperaturePanel } from '@/components/dashboard/FleetCharts'
import FleetStatus from '@/components/dashboard/FleetStatus'
import Highlights from '@/components/dashboard/Highlights'
import NeedsAttention from '@/components/dashboard/NeedsAttention'
import { attentionRows } from '@/components/dashboard/attention'
import CollectorBanner, { collectorProblem } from '@/components/feedback/CollectorBanner'
import EmptyState from '@/components/feedback/EmptyState'
import ErrorState from '@/components/feedback/ErrorState'
import Panel from '@/components/layout/Panel'
import MinerTable, { sortByProblem } from '@/components/miners/MinerTable'
import { isSetupDismissed } from '@/components/setup/setupState'
import { isHighlightEvent, isProblemEvent } from '@/lib/activity'
import api from '@/lib/api'
import { useIsAdmin } from '@/lib/AuthContext'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { currentRange } from '@/lib/currentRange'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { toAnalyticsParams } from '@/lib/timeRange'
import useLatestRequest from '@/lib/useLatestRequest'
import { useMinersSummary } from '@/lib/useMinersSummary'
import { cn } from '@/lib/utils'
import useViewportWidth, { tableColumns } from '@/lib/useViewportWidth'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { Server } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

const MAX_MINERS = 12
const SHORT_LIST = 10
const HIGHLIGHTS = 4
const MARKER_TYPES = ['device_offline', 'auto_restart', 'best_difficulty', 'collector_down', 'temperature_high']
const QUIET_LINK =
  'rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'

const orNull = (request) => request.then((res) => res.data, () => null)

export default function OverviewDashboard() {
  const width = useViewportWidth()
  const isAdmin = useIsAdmin()
  const { range } = useTimeRange()
  const rangeKey =
    range.mode === 'custom' ? `${range.from?.getTime?.()}-${range.to?.getTime?.()}` : range.key
  const { summary, loading: summaryLoading, reload: reloadSummary } = useMinersSummary()
  const [charts, setCharts] = useState({
    analytics: null,
    analyticsRange: null,
    answeredRange: null,
    incidents: [],
    loading: true,
  })
  const [status, setStatus] = useState({
    alerts: [],
    alertsAnswered: false,
    alertsFailed: false,
    criticalCount: 0,
    highlights: [],
    collector: null,
    firmwareUpdates: 0,
  })
  const [updatedAt, setUpdatedAt] = useState(null)
  const startChartRequest = useLatestRequest()
  const startStatusRequest = useLatestRequest()

  const loadCharts = useCallback(async () => {
    const isCurrent = startChartRequest()
    const live = currentRange(range)
    const [analytics, activity] = await Promise.all([
      orNull(api.get('/api/overview/analytics/', { params: toAnalyticsParams(live) })),
      orNull(
        api.get('/api/activity/', {
          params: {
            open: 'false',
            kind: 'all',
            limit: 40,
            since: live.from?.toISOString?.() || undefined,
            until: live.mode === 'custom' ? live.to?.toISOString?.() : undefined,
          },
        }),
      ),
    ])
    if (!isCurrent()) return
    setCharts((previous) => ({
      analytics: analytics || previous.analytics,
      analyticsRange: analytics ? rangeKey : previous.analyticsRange,
      answeredRange: rangeKey,
      incidents: (activity?.results || []).filter((e) => MARKER_TYPES.includes(e.event_type)),
      loading: false,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the range object is rebuilt on each render
  }, [rangeKey, range.hours, range.days])

  const loadStatus = useCallback(async () => {
    const isCurrent = startStatusRequest()
    const [problems, highlights, collector, firmware] = await Promise.all([
      orNull(api.get('/api/activity/', { params: { open: 'true', kind: 'problem', limit: 200 } })),
      orNull(api.get('/api/activity/', { params: { open: 'false', kind: 'highlight', limit: 5 } })),
      fetchCollectorStatus(),
      orNull(api.get('/api/firmware/')),
    ])
    if (!isCurrent()) return
    setStatus((previous) => ({
      alerts: problems ? (problems.results || []).filter(isProblemEvent) : previous.alerts,
      alertsAnswered: previous.alertsAnswered || !!problems,
      alertsFailed: !problems && !previous.alertsAnswered,
      criticalCount: problems ? problems.critical_open_count ?? 0 : previous.criticalCount,
      highlights: highlights ? (highlights.results || []).filter(isHighlightEvent).slice(0, HIGHLIGHTS) : previous.highlights,
      collector,
      firmwareUpdates: firmware?.updates_available || 0,
    }))
    setUpdatedAt(new Date())
  }, [startStatusRequest])

  useEffect(() => {
    setCharts((previous) => ({ ...previous, loading: true }))
    loadCharts()
  }, [loadCharts])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  const refresh = () => {
    reloadSummary()
    loadStatus()
    loadCharts()
  }
  useRefreshOnVisible(refresh, { intervalMs: status.criticalCount > 0 ? 60000 : 120000, updatedAt })

  const { analytics } = charts
  const chartsMatchRange = !!analytics && charts.analyticsRange === rangeKey
  const chartsPending = !chartsMatchRange && (charts.loading || charts.answeredRange !== rangeKey)

  if (!summary && !summaryLoading && !analytics && !charts.loading) {
    return (
      <ErrorState
        title="Unable to load overview"
        description="Could not load your miners or the charts. Check that the API is running and try again."
        onRetry={refresh}
        className="h-96"
      />
    )
  }

  const minerCount = summary ? summary.miners.length : analytics?.overview?.total_devices
  if (minerCount === 0) {
    if (isAdmin && !isSetupDismissed()) return <Navigate to="/setup" replace />
    return (
      <EmptyState
        icon={Server}
        title="No miners yet"
        description={
          isAdmin
            ? 'Add a Bitaxe, Avalon, or other supported miner to start monitoring your fleet.'
            : 'An admin can add them in Settings.'
        }
        action={isAdmin ? { label: 'Open setup guide', to: '/setup' } : undefined}
      />
    )
  }

  const collector = {
    reachable: status.collector?.reachable,
    newestSampleAt: summary?.newest_sample_at,
    pollingMinutes: summary?.polling_interval_minutes,
    enabledCount: summary?.fleet.enabled,
  }
  const limit = summary?.temperature_limit_c
  const miners = summary ? sortByProblem(summary.miners, limit) : []
  const stale = collectorProblem(collector)
  const short = miners.length > MAX_MINERS
  const rows = attentionRows({
    events: status.alerts,
    miners,
    temperatureLimit: limit,
    collector: status.collector,
  })

  const showAttention =
    (status.alertsAnswered || status.alertsFailed) && !summaryLoading && (rows.length > 0 || (!!summary && !stale))

  return (
    <div className="space-y-4">
      <CollectorBanner {...collector} noReadingsText={summary ? undefined : ''} />

      {summary && (
        <FleetStatus
          summary={summary}
          bestShare={analytics?.best_share}
          trends={chartsMatchRange ? analytics.trends : null}
          showTime={!stale}
        />
      )}
      {!summary && summaryLoading && <FleetSkeleton />}
      {!summary && !summaryLoading && (
        <ErrorState
          title="Could not load your miners"
          description="The charts below are still up to date. Try again."
          onRetry={reloadSummary}
        />
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        {showAttention && <NeedsAttention rows={rows} failed={status.alertsFailed} className="xl:order-last" />}
        <div className={cn('min-w-0', showAttention ? 'xl:col-span-2' : 'xl:col-span-3')}>
          {chartsMatchRange && (
            <HashratePanel analytics={analytics} range={range} incidents={charts.incidents} className="h-full" />
          )}
          {chartsPending && <ChartsSkeleton />}
          {!chartsMatchRange && !chartsPending && (
            <ErrorState
              title="Could not load the charts"
              description="The miner values are still up to date. Try again."
              onRetry={loadCharts}
              className="h-full"
            />
          )}
        </div>
      </div>

      {summary && (
        <Panel aria-label="Miners" className="pb-2 sm:pb-3">
          <MinerTable
            miners={short ? miners.slice(0, SHORT_LIST) : miners}
            temperatureLimit={limit}
            columns={tableColumns(width).filter((column) => column !== 'efficiency')}
          />
          {short && (
            <p className="border-t py-3 text-sm">
              <Link to="/mining" className={QUIET_LINK}>
                All {miners.length} miners
              </Link>
            </p>
          )}
        </Panel>
      )}

      {chartsMatchRange && (
        <div className="grid gap-4 xl:grid-cols-3">
          <TemperaturePanel analytics={analytics} range={range} className="xl:col-span-2" />
          <PeriodPanel analytics={analytics} range={range} />
        </div>
      )}

      {!summaryLoading && <Highlights events={status.highlights} firmwareUpdates={status.firmwareUpdates} />}
    </div>
  )
}

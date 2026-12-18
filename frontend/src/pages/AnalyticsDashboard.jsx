import AssumptionsLine from '@/components/analytics/AssumptionsLine'
import CompareTab from '@/components/analytics/CompareTab'
import EnergyCostTab from '@/components/analytics/EnergyCostTab'
import LuckTab from '@/components/analytics/LuckTab'
import { resolveAssumptions } from '@/components/analytics/assumptions'
import ErrorState from '@/components/feedback/ErrorState'
import DataFreshness from '@/components/metrics/DataFreshness'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import api from '@/lib/api'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { formatRangeWindow, toAnalyticsParams } from '@/lib/timeRange'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const TABS = [
  { value: 'luck', label: 'Luck' },
  { value: 'energy', label: 'Energy & cost' },
  { value: 'compare', label: 'Compare devices' },
]

const resolveTab = (value) => (TABS.some((t) => t.value === value) ? value : TABS[0].value)

function AnalyticsSkeleton() {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <Skeleton className="h-7 sm:h-8 w-48 sm:w-64" />
        <Skeleton className="h-4 w-72 sm:w-96 mt-2" />
      </div>
      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-24 sm:h-32" />
        ))}
      </div>
      <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
        <Skeleton className="h-72 sm:h-96" />
        <Skeleton className="h-72 sm:h-96" />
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

  useEffect(() => {
    // Refresh network data (BTC price, hashrate) when visiting analytics page
    const refreshNetworkData = async () => {
      try {
        await api.post('/api/settings/network-data/refresh/')
      } catch (err) {
        console.error('Error refreshing network data:', err)
      }
    }

    refreshNetworkData()
    fetchAnalytics()
    const interval = setInterval(fetchAnalytics, 300000) // Refresh every 5 minutes
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.key, range.from?.getTime?.(), range.to?.getTime?.(), range.hours, range.days])

  const fetchAnalytics = async () => {
    try {
      const response = await api.get('/api/analytics/detailed/', {
        params: toAnalyticsParams(range),
      })
      setAnalytics(response.data)
      setUpdatedAt(new Date())
      setError(null)
    } catch (err) {
      console.error('Error fetching analytics:', err)
      setError('Failed to load analytics data')
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <AnalyticsSkeleton />
  }

  if (error || !analytics) {
    return (
      <ErrorState
        title="Unable to load analytics"
        description={error || 'Could not load analytics data. Check that the API is running and try again.'}
        onRetry={() => {
          setLoading(true)
          fetchAnalytics()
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

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Insights & predictions · period analysis for{' '}
            <span className="font-medium text-foreground/80">{range.label.toLowerCase()}</span>
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground/80 sm:text-xs">
            {formatRangeWindow(range)}
          </p>
        </div>
        <DataFreshness updatedAt={updatedAt} />
      </div>

      <AssumptionsLine assumptions={assumptions} />

      <Tabs
        value={tab}
        onValueChange={(value) => setSearchParams({ tab: value }, { replace: true })}
        className="space-y-4 sm:space-y-6"
      >
        <TabsList className="w-auto max-w-full justify-start">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="luck">
          <LuckTab
            prediction={prediction}
            topShares={topShares}
            rangeLabel={range.label}
            rangeHours={range.hours}
            assumptions={assumptions}
          />
        </TabsContent>
        <TabsContent value="energy">
          <EnergyCostTab energy={energy} cost={cost} rangeHours={range.hours} />
        </TabsContent>
        <TabsContent value="compare">
          <CompareTab devices={devices} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

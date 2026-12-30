import { useIsAdmin } from '@/lib/AuthContext'
import useViewportWidth, { tableColumns } from '@/lib/useViewportWidth'
import Panel from '@/components/layout/Panel'
import AdvisorPanel from '@/components/devices/AdvisorPanel'
import { UpdateMarker } from '@/components/devices/FirmwareStatus'
import CollectorBanner from '@/components/feedback/CollectorBanner'
import EmptyState from '@/components/feedback/EmptyState'
import ErrorState from '@/components/feedback/ErrorState'
import StatLine from '@/components/metrics/StatLine'
import MinerTable from '@/components/miners/MinerTable'
import FleetToolbar from '@/components/mining/FleetToolbar'
import MinerCards from '@/components/mining/MinerCards'
import { SORT_KEYS, filterMiners, sortMiners } from '@/components/mining/minerList'
import PoolTab from '@/components/mining/PoolTab'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import api from '@/lib/api'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { firmwareKey, indexFirmware } from '@/lib/firmware'
import { formatDateTime, formatHashrate, formatPower, formatRelativeTime } from '@/lib/formatters'
import useLatestRequest from '@/lib/useLatestRequest'
import { useMinersSummary } from '@/lib/useMinersSummary'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { RefreshCw, Server } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const CARD_LIMIT = 6

const DEFAULTS = { tab: 'fleet', search: '', status: 'all', make: 'all' }

function FleetSkeleton() {
  return (
    <div role="status" aria-label="Loading miners" className="space-y-4">
      {[...Array(6)].map((_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  )
}

export default function MiningDashboard() {
  const isAdmin = useIsAdmin()
  const { summary, loading, reload } = useMinersSummary()
  const [firmware, setFirmware] = useState({})
  const [collector, setCollector] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [poolKey, setPoolKey] = useState(0)
  const startRequest = useLatestRequest()
  const width = useViewportWidth()
  const [searchParams, setSearchParams] = useSearchParams()

  const loadExtras = useCallback(async () => {
    const isCurrent = startRequest()
    const [firmwareRes, status] = await Promise.all([
      api.get('/api/firmware/').catch(() => null),
      fetchCollectorStatus(),
    ])
    if (!isCurrent()) return
    if (firmwareRes) setFirmware(indexFirmware(firmwareRes.data))
    setCollector(status)
  }, [startRequest])

  useEffect(() => {
    loadExtras()
  }, [loadExtras])

  const refresh = useCallback(() => Promise.all([reload(), loadExtras()]), [reload, loadExtras])
  useRefreshOnVisible(refresh, { intervalMs: 120000 })

  const refreshNow = async () => {
    setRefreshing(true)
    setPoolKey((key) => key + 1)
    await refresh()
    setRefreshing(false)
  }

  const setParams = (changes) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [key, value] of Object.entries(changes)) {
          if (value && value !== DEFAULTS[key]) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )

  const miners = summary?.miners ?? []
  const fleet = summary?.fleet
  const limit = summary?.temperature_limit_c

  const tab = searchParams.get('tab') === 'pool' ? 'pool' : 'fleet'
  const search = searchParams.get('search') || ''
  const statusParam = searchParams.get('status')
  const status = ['online', 'offline'].includes(statusParam) ? statusParam : 'all'
  const makeCounts = miners.reduce((counts, m) => ({ ...counts, [m.make]: (counts[m.make] || 0) + 1 }), {})
  const make = makeCounts[searchParams.get('make')] ? searchParams.get('make') : 'all'
  const viewParam = searchParams.get('view')
  const view = ['table', 'cards'].includes(viewParam) ? viewParam : miners.length > CARD_LIMIT ? 'table' : 'cards'
  const sortKey = searchParams.get('sort')
  const sort = SORT_KEYS.includes(sortKey) ? { key: sortKey, desc: searchParams.get('dir') !== 'asc' } : null

  // Third click returns to the default order: problems first
  const onSort = (key) => {
    if (sort?.key !== key) setParams({ sort: key, dir: null })
    else if (sort.desc) setParams({ sort: key, dir: 'asc' })
    else setParams({ sort: null, dir: null })
  }

  const shown = sortMiners(filterMiners(miners, { search, status, make }), sort, limit)
  const firmwareOf = (miner) => firmware[firmwareKey(miner.make, miner.device_id)]
  const newest = summary?.newest_sample_at

  const list = () => {
    if (!summary) {
      if (loading) return <FleetSkeleton />
      return (
        <ErrorState
          title="Could not load your miners"
          description="Check that the API is running and try again."
          onRetry={refreshNow}
        />
      )
    }
    if (miners.length === 0) {
      return (
        <EmptyState
          icon={Server}
          title="No miners yet"
          description={
            isAdmin
              ? 'Add your Bitaxe, Avalon, NMAxe or NerdNOS miners in Settings.'
              : 'An admin can add them in Settings.'
          }
          action={isAdmin ? { label: 'Open Settings', to: '/settings' } : undefined}
        />
      )
    }
    return (
      <>
        <FleetToolbar
          search={search}
          status={status}
          make={make}
          makeCounts={makeCounts}
          view={view}
          onChange={(key, value) => setParams({ [key]: value })}
        />
        {shown.length === 0 ? (
          <EmptyState
            icon={Server}
            title="No miners match the filters"
            description="Try another search, status or make."
            action={{
              label: 'Clear filters',
              onClick: () => setParams({ search: null, status: null, make: null }),
            }}
          />
        ) : view === 'cards' && width >= 768 ? (
          <MinerCards miners={shown} temperatureLimit={limit} firmwareOf={firmwareOf} />
        ) : (
          <Panel className="pb-2 sm:pb-3">
            <MinerTable
              miners={shown}
              temperatureLimit={limit}
              columns={tableColumns(width)}
              sort={sort ?? undefined}
              onSort={onSort}
              renderExtra={(miner) => <UpdateMarker entry={firmwareOf(miner)} />}
              offlineDetails
            />
          </Panel>
        )}
      </>
    )
  }

  return (
    <div className="space-y-4">
      {!summary && loading && <Skeleton className="h-7 w-72 max-w-full" />}
      {miners.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <StatLine
            className="flex flex-wrap gap-x-6 gap-y-1"
            items={[
              { label: 'Miners online', value: `${fleet.online} of ${fleet.enabled} online` },
              { label: 'Hashrate', value: formatHashrate(fleet.hashrate_ghs) },
              { label: 'Power', value: formatPower(fleet.power_watts) },
            ]}
          />
          <div className="flex items-center gap-2 text-sm text-muted-foreground sm:ml-auto">
            <span title={newest ? formatDateTime(newest) : undefined}>
              {newest ? `Newest reading ${formatRelativeTime(newest).toLowerCase()}` : 'No readings yet'}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 sm:h-9 sm:w-9"
              onClick={refreshNow}
              disabled={refreshing}
              aria-label="Refresh"
              title="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            </Button>
          </div>
        </div>
      )}

      <CollectorBanner
        reachable={collector?.reachable}
        newestSampleAt={newest}
        pollingMinutes={summary?.polling_interval_minutes}
        enabledCount={fleet?.enabled}
      />

      <Tabs value={tab} onValueChange={(value) => setParams({ tab: value })}>
        <TabsList>
          <TabsTrigger value="fleet">
            Fleet
          </TabsTrigger>
          <TabsTrigger value="pool">
            Pool
          </TabsTrigger>
        </TabsList>

        <TabsContent value="fleet" className="mt-4 space-y-4">
          {list()}
          <AdvisorPanel />
        </TabsContent>

        <TabsContent value="pool" className="mt-4">
          <PoolTab key={poolKey} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

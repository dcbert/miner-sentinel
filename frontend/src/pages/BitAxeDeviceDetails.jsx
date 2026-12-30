import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'

import DeviceControls from '@/components/devices/DeviceControls'
import DeviceDetailsTab from '@/components/devices/DeviceDetailsTab'
import DeviceHeader from '@/components/devices/DeviceHeader'
import DeviceNotice from '@/components/devices/DeviceNotice'
import DevicePerformance from '@/components/devices/DevicePerformance'
import DeviceStats from '@/components/devices/DeviceStats'
import CollectorBanner from '@/components/feedback/CollectorBanner'
import ErrorState from '@/components/feedback/ErrorState'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import api from '@/lib/api'
import { useIsAdmin } from '@/lib/AuthContext'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { runCollectorPoll } from '@/lib/collectorPoll'
import { currentRange } from '@/lib/currentRange'
import { deviceApiPath, getDeviceStatus } from '@/lib/devices'
import { firmwareKey, indexFirmware } from '@/lib/firmware'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { toTimeRangeParams } from '@/lib/timeRange'
import useLatestRequest from '@/lib/useLatestRequest'
import { useMinersSummary } from '@/lib/useMinersSummary'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'

const TABS = [
  ['performance', 'Performance'],
  ['details', 'Details'],
  ['controls', 'Controls'],
]
// Names of earlier tabs, kept for saved links
const OLD_TABS = { hardware: 'details', network: 'details', system: 'details' }

function resolveTab(value, tabs) {
  const tab = OLD_TABS[value] || value
  return tabs.some(([key]) => key === tab) ? tab : 'performance'
}

export default function BitAxeDeviceDetails() {
  const { deviceId, make: makeParam } = useParams()
  const make = makeParam || 'bitaxe'
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const isAdmin = useIsAdmin()
  const tabs = isAdmin ? TABS : TABS.filter(([value]) => value !== 'controls')
  const tab = resolveTab(searchParams.get('tab'), tabs)
  const { range } = useTimeRange()
  // Keyed by miner, so that a failed refresh never shows another miner's page
  const [loaded, setLoaded] = useState(null)
  const [firmware, setFirmware] = useState(null)
  const [collectorReachable, setCollectorReachable] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [rechecking, setRechecking] = useState(false)
  const startRequest = useLatestRequest()
  const { summary, reload: reloadSummary } = useMinersSummary()

  const key = firmwareKey(make, deviceId)
  const data = loaded?.key === key ? loaded.data : null

  useEffect(() => {
    fetchDeviceDetails()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, make, range.key, range.from?.getTime?.(), range.to?.getTime?.(), range.hours])

  useRefreshOnVisible(
    () => {
      fetchDeviceDetails({ background: true })
      reloadSummary()
    },
    { intervalMs: 120000, updatedAt },
  )

  const fetchDeviceDetails = async ({ background = false } = {}) => {
    const isCurrent = startRequest()
    fetchCollectorStatus().then((status) => isCurrent() && setCollectorReachable(status?.reachable ?? null))
    try {
      if (!background) setLoading(true)
      const params = toTimeRangeParams(currentRange(range))
      const response = await api.get(`${deviceApiPath(make, deviceId)}/details/`, { params })
      if (!isCurrent()) return
      setLoaded({ key, data: response.data })
      setRefreshFailed(false)
      api
        .get('/api/firmware/')
        .then((res) => isCurrent() && setFirmware(indexFirmware(res?.data)[key] || null))
        .catch(() => isCurrent() && setFirmware(null))
      setUpdatedAt(new Date())
    } catch (error) {
      if (!isCurrent()) return
      console.error('Error fetching device details:', error)
      setRefreshFailed(true)
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }

  // The range can change while the poll runs
  const fetchRef = useRef(fetchDeviceDetails)
  fetchRef.current = fetchDeviceDetails

  const refresh = () => {
    fetchRef.current()
    reloadSummary()
  }

  const checkAgain = async () => {
    setRechecking(true)
    await runCollectorPoll()
    await fetchRef.current()
    reloadSummary()
    setRechecking(false)
  }

  if (loading && !data) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading miner">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-5 w-full max-w-md" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:flex sm:gap-14">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-16 sm:w-40" />
          ))}
        </div>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-80" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/mining')} className="gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Mining
        </Button>
        <ErrorState
          title="Miner not found"
          description="This miner could not be loaded. It may have been removed or the API is unavailable."
          onRetry={() => fetchDeviceDetails()}
        />
      </div>
    )
  }

  const { device, latest_mining: mining, latest_hardware: hardware, latest_system: system } = data
  const status = getDeviceStatus(device)
  const greyed = status === 'offline' || status === 'inactive'
  const version = firmware?.installed_version || system?.firmware_version || system?.version || null
  const lastReading = mining?.recorded_at || hardware?.recorded_at

  return (
    <div className="space-y-6">
      <CollectorBanner
        reachable={collectorReachable}
        newestSampleAt={summary?.newest_sample_at}
        pollingMinutes={summary?.polling_interval_minutes}
        enabledCount={summary?.fleet?.enabled}
      />

      <DeviceHeader
        device={device}
        make={make}
        deviceId={deviceId}
        firmware={firmware}
        version={version}
        lastReading={lastReading}
        onRefresh={refresh}
        refreshing={loading}
      />

      {refreshFailed && (
        <p role="status" className="text-sm text-status-warning-fg">
          Could not refresh. The page shows the last values that loaded.
        </p>
      )}

      <DeviceNotice device={device} onCheckAgain={checkAgain} checking={rechecking} />

      {(mining || hardware) && (
        <DeviceStats
          make={make}
          deviceId={deviceId}
          refreshKey={updatedAt}
          mining={mining}
          hardware={hardware}
          system={system}
          temperatureLimit={summary?.temperature_limit_c}
          greyed={greyed}
        />
      )}

      <Tabs
        value={tab}
        onValueChange={(value) =>
          setSearchParams(
            (params) => {
              params.set('tab', value)
              return params
            },
            { replace: true },
          )
        }
        className="space-y-4"
      >
        <TabsList>
          {tabs.map(([value, label]) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="performance">
          <DevicePerformance data={data} range={range} offline={status === 'offline'} temperatureLimit={summary?.temperature_limit_c} />
        </TabsContent>

        <TabsContent value="details">
          <DeviceDetailsTab device={device} data={data} firmware={firmware} headerVersion={version} greyed={greyed} />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="controls">
            <DeviceControls
              make={make}
              deviceId={deviceId}
              device={{ ...device, latest_hardware: hardware, latest_system: system }}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

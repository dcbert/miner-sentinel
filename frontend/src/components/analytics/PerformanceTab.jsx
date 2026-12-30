import LostHashrate from '@/components/analytics/LostHashrate'
import MinerSettings from '@/components/analytics/MinerSettings'
import PoolComparison from '@/components/analytics/PoolComparison'
import SettingChanges from '@/components/analytics/SettingChanges'
import useAnalyticsPart from '@/components/analytics/useAnalyticsPart'
import ErrorState from '@/components/feedback/ErrorState'
import { Skeleton } from '@/components/ui/skeleton'

function Part({ part, title, className, children }) {
  if (part.data) return children(part.data)
  if (part.failed) {
    return <ErrorState title={title} description="The other parts of this page still work. Try again." onRetry={part.retry} />
  }
  return <Skeleton className={className} aria-busy="true" aria-label="Loading" />
}

/** Which miner loses hashrate, since when, and what a change did. */
export default function PerformanceTab({ range, refreshKey }) {
  const performance = useAnalyticsPart('/api/analytics/performance/', range, refreshKey)
  const changes = useAnalyticsPart('/api/analytics/changes/', null, refreshKey)
  const settings = useAnalyticsPart('/api/analytics/settings/', null, refreshKey)

  return (
    <div className="space-y-6">
      <Part part={performance} title="Could not load the lost hashrate" className="h-96">
        {(data) => <LostHashrate data={data} rangeLabel={range.label} />}
      </Part>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Part part={changes} title="Could not load the changes" className="h-64">
          {(data) => <SettingChanges changes={data.changes} />}
        </Part>
        <div className="min-w-0 space-y-6">
          {performance.data && <PoolComparison pool={performance.data.pool} />}
          <Part part={settings} title="Could not load the settings" className="h-48">
            {(data) => <MinerSettings miners={data.miners} />}
          </Part>
        </div>
      </div>
    </div>
  )
}

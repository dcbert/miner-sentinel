import { useIsAdmin } from '@/lib/AuthContext'
import { formatRelativeTime, formatTime } from '@/lib/formatters'
import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'

const MISSED_POLLS = 3

/** 'down', 'late' or null. `newestSampleAt` is the newest reading of any enabled miner. */
export function collectorProblem({ reachable, newestSampleAt, pollingMinutes = 2, enabledCount = 1, now = Date.now() }) {
  if (reachable === false) return 'down'
  if (!newestSampleAt || enabledCount === 0) return null
  const age = now - new Date(newestSampleAt).getTime()
  return age > MISSED_POLLS * Math.max(pollingMinutes, 1) * 60000 ? 'late' : null
}

export default function CollectorBanner(props) {
  const isAdmin = useIsAdmin()
  const problem = collectorProblem(props)
  if (!problem) return null
  const { newestSampleAt, noReadingsText = 'There are no readings yet.' } = props
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-status-critical/30 bg-status-critical/10 px-4 py-3 text-sm"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-status-critical-fg" aria-hidden />
      <p className="min-w-0 flex-1 basis-60">
        <span className="font-medium text-status-critical-fg">
          {problem === 'down' ? 'The data collector is not responding.' : 'No new readings from your miners.'}
        </span>{' '}
        {newestSampleAt
          ? `Values are from ${formatTime(newestSampleAt)} (${formatRelativeTime(newestSampleAt)}).`
          : noReadingsText}
      </p>
      {isAdmin && (
        <Link to="/settings?tab=data" className="font-medium underline underline-offset-4">
          Open Data & costs
        </Link>
      )}
    </div>
  )
}

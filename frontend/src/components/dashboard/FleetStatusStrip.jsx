import { formatHashrate, formatPower } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { Link } from 'react-router-dom'

/**
 * Fleet state from enabled devices only: critical when one is offline or an alert is critical,
 * warning for other open alerts, online otherwise.
 */
export function getFleetState({ enabledCount, offlineCount, openCount, criticalCount }) {
  if (enabledCount === 0) return 'unknown'
  if (offlineCount > 0 || criticalCount > 0) return 'critical'
  if (openCount > 0) return 'warning'
  return 'online'
}

const TONE = {
  critical: 'border-status-critical/30 bg-status-critical/10 text-status-critical-fg',
  warning: 'border-status-warning/30 bg-status-warning/10 text-status-warning-fg',
  neutral: 'border-border bg-muted text-foreground',
}

function Chip({ to, tone = 'neutral', children }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium tabular-metrics transition-colors hover:brightness-110',
        TONE[tone],
      )}
    >
      {children}
    </Link>
  )
}

export default function FleetStatusStrip({
  state,
  onlineCount,
  enabledCount,
  offlineCount,
  openCount,
  criticalCount,
  hashrateGhs,
  powerWatts,
}) {
  const fine = state === 'online'
  return (
    <section
      aria-label="Fleet status"
      className={cn(
        'flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5',
        state === 'critical' && 'border-status-critical/30 bg-status-critical/5',
        state === 'warning' && 'border-status-warning/30 bg-status-warning/5',
        fine && 'border-status-online/25 bg-status-online/5',
        state === 'unknown' && 'border-border bg-card',
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Link
          to="/mining"
          className={cn(
            'text-2xl font-bold tabular-metrics sm:text-3xl',
            fine ? 'text-status-online-fg' : 'text-foreground',
          )}
        >
          {onlineCount} of {enabledCount} online
        </Link>
        {fine && <span className="text-sm font-medium text-status-online-fg">All systems normal</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {offlineCount > 0 && (
          <Chip to="/mining?status=offline" tone="critical">
            {offlineCount} offline
          </Chip>
        )}
        {openCount > 0 && (
          <Chip to="/activity" tone={criticalCount > 0 ? 'critical' : 'warning'}>
            {openCount} alert{openCount === 1 ? '' : 's'}
          </Chip>
        )}
        <Chip to="/mining">{formatHashrate(hashrateGhs)}</Chip>
        <Chip to="/mining">{formatPower(powerWatts)}</Chip>
      </div>
    </section>
  )
}

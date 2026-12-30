import { Button } from '@/components/ui/button'
import { getDeviceAvailability, getDeviceStatus } from '@/lib/devices'
import { formatDateTime, formatRelativeTime, formatTime } from '@/lib/formatters'
import { RefreshCw } from 'lucide-react'

function lastSeenText(since) {
  if (!since) return 'Never reached. No values have been collected yet.'
  const recent = Date.now() - since.getTime() < 24 * 3600 * 1000
  return `Last seen ${recent ? formatTime(since) : formatDateTime(since)}. Values below are the last known.`
}

/** Why the values of a miner are not live; nothing for an online miner. */
export default function DeviceNotice({ device, onCheckAgain, checking }) {
  const status = getDeviceStatus(device)
  const availability = getDeviceAvailability(device)

  if (availability.isOffline) {
    return (
      <div
        className="flex flex-col gap-3 rounded-lg border border-status-critical/40 bg-status-critical/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        role="alert"
      >
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-status-critical-fg">
            {availability.duration ? `Offline for ${availability.duration}` : 'Offline'}
          </p>
          {availability.reason && <p className="break-words">{availability.reason}</p>}
          <p className="text-foreground/80">{lastSeenText(availability.since)}</p>
        </div>
        <Button variant="outline" size="sm" onClick={onCheckAgain} disabled={checking} className="h-11 shrink-0 self-start sm:h-9 sm:self-auto">
          <RefreshCw className={`mr-2 h-4 w-4 ${checking ? 'animate-spin' : ''}`} aria-hidden />
          Check again
        </Button>
      </div>
    )
  }

  if (status !== 'stale' && status !== 'inactive') return null
  const seen = device.last_seen_at ? ` Last seen ${formatRelativeTime(device.last_seen_at)}.` : ''
  return (
    <p role="status" className={`text-sm ${status === 'stale' ? 'text-status-warning-fg' : 'text-muted-foreground'}`}>
      {status === 'stale'
        ? 'The last reading is older than expected. Values below are the last known.'
        : 'This miner is disabled, so MinerSentinel does not read it.'}
      {seen}
    </p>
  )
}

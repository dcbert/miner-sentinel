import StatusBadge from '@/components/status/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { answeredText } from '@/lib/collectorPoll'

const STATES = {
  healthy: ['ok', 'Healthy'],
  starting: ['ok', 'Starting'],
  degraded: ['warning', 'Degraded'],
  unhealthy: ['critical', 'No miner answering'],
}

export default function CollectorState({ collector }) {
  const { reachable, status, devices_total: total, devices_answered: answered } = collector || {}
  const state = reachable === false ? ['critical', 'Unreachable'] : STATES[status]

  return (
    <div className="flex flex-wrap items-center gap-2">
      {state ? (
        <StatusBadge status={state[0]}>{state[1]}</StatusBadge>
      ) : (
        <Badge variant="outline" className="text-muted-foreground">
          {status === 'no_devices' ? 'No miners' : 'Status unknown'}
        </Badge>
      )}
      {reachable !== false && total > 0 && (
        <span className="text-xs text-muted-foreground sm:text-sm">
          {answeredText(answered, total)} at the last poll
        </span>
      )}
    </div>
  )
}

import SettingRow from '@/components/layout/SettingRow'
import StatusBadge from '@/components/status/StatusBadge'
import { Button } from '@/components/ui/button'
import { describePollResult, runCollectorPoll } from '@/lib/collectorPoll'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'

const LABELS = { ok: 'Success', warning: 'Attention', critical: 'Failed' }

export default function ManualPoll({ onFinished }) {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)

  const poll = async () => {
    setRunning(true)
    setResult(null)
    const outcome = await runCollectorPoll()
    setResult(describePollResult(outcome))
    await onFinished?.()
    setRunning(false)
  }

  return (
    <SettingRow
      label="Manual reading"
      hint="Ask every miner for new values"
      below={
        <div role="status" className="text-sm">
          {running && <p className="mt-2 text-muted-foreground">Asking the miners. This can take a minute.</p>}
          {!running && result && (
            <div className="mt-2 flex flex-wrap items-start gap-2">
              <StatusBadge status={result.status}>{LABELS[result.status]}</StatusBadge>
              <span className="min-w-0 break-words">{result.text}</span>
            </div>
          )}
        </div>
      }
    >
      <Button variant="outline" onClick={poll} disabled={running}>
        {running && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {running ? 'Reading…' : 'Read miners now'}
      </Button>
    </SettingRow>
  )
}

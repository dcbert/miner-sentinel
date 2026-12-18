/**
 * Guided auto-tune card: start, watch, cancel and revert a tuning run.
 * The run itself lives in the data-service; this card only polls its state.
 */
import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Wand2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import StatusBadge from '@/components/status/StatusBadge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { formatHashrate, formatNumber, formatPower, formatTemp, MISSING } from '@/lib/formatters'

const POLL_MS = 5000

const RUN_LABELS = {
  running: 'Running',
  restoring: 'Restoring settings',
  completed: 'Finished',
  cancelled: 'Cancelled',
  aborted: 'Stopped, nothing safe found',
  failed: 'Failed',
  interrupted: 'Interrupted by a restart',
  reverted: 'Reverted to your settings',
}

const STEP_BADGE = {
  ok: ['ok', 'Within limits'],
  running: ['warning', 'Running'],
  limit: ['critical', 'Limit reached'],
  low_hashrate: ['critical', 'Hashrate too low'],
  not_applied: ['critical', 'Not applied'],
  no_answer: ['critical', 'No answer'],
  interrupted: ['warning', 'Interrupted'],
}

export function isActiveRun(run) {
  return !!run && (run.status === 'running' || run.status === 'restoring')
}

export function describeStep(step) {
  if (step.workmode !== undefined && step.workmode !== null) return step.label
  return `${formatNumber(step.frequency)} MHz / ${formatNumber(step.voltage)} mV`
}

function describeOriginal(original, make) {
  if (!original || !Object.keys(original).length) return MISSING
  if (make === 'avalon') return ['Low', 'Mid', 'High'][original.workmode] || MISSING
  return `${formatNumber(original.frequency)} MHz / ${formatNumber(original.voltage)} mV`
}

function StepTable({ run }) {
  const best = run.result?.best_index
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Step</TableHead>
          <TableHead>Setting</TableHead>
          <TableHead>Hashrate</TableHead>
          <TableHead>Power</TableHead>
          <TableHead>J/TH</TableHead>
          <TableHead>Chip</TableHead>
          <TableHead>VR</TableHead>
          <TableHead>Result</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {run.steps.map((s) => {
          const [status, word] = STEP_BADGE[s.status] || ['unknown', s.status]
          return (
            <TableRow key={s.index} data-testid={`tune-step-${s.index}`}>
              <TableCell>{s.index + 1}</TableCell>
              <TableCell>
                {describeStep(s)}
                {run.status === 'completed' && best === s.index && (
                  <Badge variant="neutral" className="ml-2">Applied</Badge>
                )}
              </TableCell>
              <TableCell>{s.hashrate_ghs != null ? formatHashrate(s.hashrate_ghs) : MISSING}</TableCell>
              <TableCell>{s.power_w ? formatPower(s.power_w) : MISSING}</TableCell>
              <TableCell>{s.efficiency_j_th != null ? formatNumber(s.efficiency_j_th, 1) : MISSING}</TableCell>
              <TableCell>{s.temp_c != null ? formatTemp(s.temp_c, 1) : MISSING}</TableCell>
              <TableCell>{s.vr_temp_c != null ? formatTemp(s.vr_temp_c, 1) : MISSING}</TableCell>
              <TableCell>
                <StatusBadge status={status}>{word}</StatusBadge>
                {s.reason && <p className="mt-1 text-xs text-muted-foreground">{s.reason}</p>}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

export default function AutoTune({ make, deviceId, disabled }) {
  const base = `/api/devices/${make}/${deviceId}/tune/`
  const isAvalon = make === 'avalon'
  const [run, setRun] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [goal, setGoal] = useState('hashrate')
  const [maxTemp, setMaxTemp] = useState('65')
  const [maxVr, setMaxVr] = useState('80')
  const [maxPower, setMaxPower] = useState('')
  const [settleMin, setSettleMin] = useState('5')
  const [sampleMin, setSampleMin] = useState('5')

  const refresh = useCallback(async () => {
    try {
      const res = await api.get(base)
      setRun(res.data?.run || null)
    } catch (err) {
      console.error(err)
    } finally {
      setLoaded(true)
    }
  }, [base])

  useEffect(() => {
    refresh()
  }, [refresh])

  const active = isActiveRun(run)
  useEffect(() => {
    if (!active) return undefined
    const id = setInterval(refresh, POLL_MS)
    return () => clearInterval(id)
  }, [active, refresh])

  function errorText(err) {
    return String(err.response?.data?.error || err.response?.data?.detail || err.message || 'Request failed')
  }

  async function start() {
    setConfirm(false)
    setBusy(true)
    try {
      const limits = { max_temp_c: Number(maxTemp) }
      if (!isAvalon) limits.max_vr_temp_c = Number(maxVr)
      if (maxPower !== '') limits.max_power_w = Number(maxPower)
      await api.post(base, {
        goal,
        limits,
        settle_s: Number(settleMin) * 60,
        sample_s: Number(sampleMin) * 60,
      })
      toast({ title: 'Auto-tune started' })
      await refresh()
    } catch (err) {
      toast({ title: 'Could not start auto-tune', description: errorText(err), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function post(path, title) {
    setBusy(true)
    try {
      await api.post(`${base}${path}/`)
      toast({ title })
      await refresh()
    } catch (err) {
      toast({ title: `${title} failed`, description: errorText(err), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const canRevert = run && ['completed', 'aborted'].includes(run.status) && run.original && Object.keys(run.original).length > 0

  return (
    <Card className="min-w-0 border-border/70 lg:col-span-2">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Wand2 className="h-4 w-4" />
          </span>
          Auto-tune
        </CardTitle>
        <CardDescription>
          {isAvalon
            ? 'Compares the Low, Mid and High work modes and applies the best one.'
            : 'Steps through your miner’s own frequency and voltage options, from stock upward, and applies the best step.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-lg border border-status-warning/30 bg-status-warning/10 px-3 py-2 text-sm text-status-warning-fg" role="note">
          Tuning pushes the hardware harder and can shorten its life. It stays inside the limits you set,
          and your current settings are restored if you cancel or something fails.
        </p>

        {!active && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="tune-goal">Goal</Label>
              <Select id="tune-goal" value={goal} onValueChange={setGoal} disabled={disabled || busy}>
                <SelectOption value="hashrate">Most hashrate</SelectOption>
                <SelectOption value="efficiency">Best J/TH</SelectOption>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tune-temp">Max chip temperature (°C)</Label>
              <Input id="tune-temp" type="number" value={maxTemp} onChange={(e) => setMaxTemp(e.target.value)} disabled={disabled || busy} />
            </div>
            {!isAvalon && (
              <div className="space-y-1.5">
                <Label htmlFor="tune-vr">Max VR temperature (°C)</Label>
                <Input id="tune-vr" type="number" value={maxVr} onChange={(e) => setMaxVr(e.target.value)} disabled={disabled || busy} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="tune-power">Max power (W)</Label>
              <Input
                id="tune-power"
                type="number"
                placeholder={isAvalon ? 'No limit' : 'Device maximum'}
                value={maxPower}
                onChange={(e) => setMaxPower(e.target.value)}
                disabled={disabled || busy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tune-settle">Settle time per step (min)</Label>
              <Input id="tune-settle" type="number" min="0.5" step="0.5" value={settleMin} onChange={(e) => setSettleMin(e.target.value)} disabled={disabled || busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tune-sample">Sample time per step (min)</Label>
              <Input id="tune-sample" type="number" min="0.5" step="0.5" value={sampleMin} onChange={(e) => setSampleMin(e.target.value)} disabled={disabled || busy} />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!active && (
            <Button disabled={disabled || busy || !loaded} onClick={() => setConfirm(true)}>
              Start auto-tune
            </Button>
          )}
          {active && (
            <Button variant="outline" disabled={busy || run.status === 'restoring'} onClick={() => post('cancel', 'Cancel requested')}>
              Cancel and restore
            </Button>
          )}
          {canRevert && (
            <Button variant="outline" disabled={disabled || busy} onClick={() => post('revert', 'Settings reverted')}>
              Revert to my settings ({describeOriginal(run.original, make)})
            </Button>
          )}
        </div>

        {run && (
          <div className="space-y-2" data-testid="tune-run">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {active && <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />}
              <span className="font-medium">{RUN_LABELS[run.status] || run.status}</span>
              <span className="text-muted-foreground">
                Your settings before the run: {describeOriginal(run.original, make)}
              </span>
            </div>
            {run.error && <p className="text-sm text-status-critical-fg">{run.error}</p>}
            {run.restored === false && (
              <p className="text-sm text-status-critical-fg" role="alert">
                The original settings could not be restored. Check the miner.
              </p>
            )}
            {run.steps?.length > 0 && <StepTable run={run} />}
          </div>
        )}
        {loaded && !run && <p className="text-sm text-muted-foreground">No auto-tune run yet for this miner.</p>}
      </CardContent>

      <Dialog open={confirm} onOpenChange={(open) => !open && setConfirm(false)}>
        <DialogContent onClose={() => setConfirm(false)}>
          <DialogHeader>
            <DialogTitle>Start auto-tune?</DialogTitle>
            <DialogDescription>
              The miner will change {isAvalon ? 'its work mode' : 'frequency and voltage'} several times and
              hash at higher power. Each step takes about {Number(settleMin) + Number(sampleMin)} minutes.
              This can shorten hardware life. Stay within what your power supply and cooling support.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="destructive" onClick={start}>Start</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

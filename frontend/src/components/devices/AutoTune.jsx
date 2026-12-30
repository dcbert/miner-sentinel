/**
 * Guided auto-tune row: start, watch, cancel and revert a tuning run.
 * The run itself lives in the data-service; this row only polls its state.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ChevronRight } from 'lucide-react'

import ConfirmDialog from '@/components/devices/controls/ConfirmDialog'
import { TOUCH } from '@/components/devices/controls/RowActions'
import TuneSteps, { describeStep } from '@/components/devices/controls/TuneSteps'
import SettingRow from '@/components/layout/SettingRow'
import StatusBadge from '@/components/status/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { deviceApiPath, formatDuration } from '@/lib/devices'
import { formatHashrate, formatNumber, formatRelativeTime, MISSING } from '@/lib/formatters'

const POLL_MS = 5000

const RUN_STATES = {
  running: ['warning', 'Running'],
  restoring: ['warning', 'Restoring settings'],
  completed: ['ok', 'Finished'],
  cancelled: ['disabled', 'Cancelled'],
  aborted: ['critical', 'Stopped for safety'],
  failed: ['critical', 'Failed'],
  interrupted: ['warning', 'Interrupted by a restart'],
  reverted: ['disabled', 'Reverted to your settings'],
}

export function isActiveRun(run) {
  return !!run && (run.status === 'running' || run.status === 'restoring')
}

function describeOriginal(original, make) {
  if (!original || !Object.keys(original).length) return MISSING
  if (make === 'avalon') return ['Low', 'Mid', 'High'][original.workmode] || MISSING
  return `${original.frequency} MHz / ${original.voltage} mV`
}

function timeText(run, active) {
  const start = new Date(run.started_at || NaN).getTime()
  if (active) return Number.isNaN(start) ? null : `${formatDuration(Date.now() - start)} elapsed`
  if (!run.finished_at) return null
  const took = Number.isNaN(start) ? '' : `, took ${formatDuration(new Date(run.finished_at).getTime() - start)}`
  return `${formatRelativeTime(run.finished_at)}${took}`
}

function outcomeText(run, active) {
  const best = run.status === 'completed' ? run.steps?.find((s) => s.index === run.result?.best_index) : null
  if (best) {
    const measured = [
      best.hashrate_ghs != null && formatHashrate(best.hashrate_ghs),
      best.efficiency_j_th != null && `${formatNumber(best.efficiency_j_th, 1)} J/TH`,
    ].filter(Boolean).join(', ')
    return `${describeStep(best)} applied${measured ? `: ${measured}` : ''}.`
  }
  if (active) {
    const step = run.steps?.[run.steps.length - 1]
    return step ? `Step ${step.index + 1}: ${describeStep(step)}.` : 'Preparing the first step.'
  }
  return run.restored ? 'Your settings were restored.' : null
}

function Field({ id, label, children }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

export default function AutoTune({ make, deviceId, disabled, collectorDown, onSettingsChanged }) {
  const base = `${deviceApiPath(make, deviceId)}/tune/`
  const isAvalon = make === 'avalon'
  const [run, setRun] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [panel, setPanel] = useState(null) // 'setup' | 'steps'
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
      setUnreadable(false)
    } catch (err) {
      console.error(err)
      setUnreadable(true)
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

  const wasActive = useRef(false)
  const changed = useRef(onSettingsChanged)
  changed.current = onSettingsChanged
  useEffect(() => {
    if (active === wasActive.current) return
    wasActive.current = active
    if (active) setPanel('steps')
    changed.current?.(active)
  }, [active])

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
      setPanel('steps')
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
      if (path === 'revert') changed.current?.(false)
    } catch (err) {
      toast({ title: `${title} failed`, description: errorText(err), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const canRevert = run && !active && (['completed', 'aborted'].includes(run.status) || run.restored === false)
    && run.original && Object.keys(run.original).length > 0
  const [badge, word] = run ? RUN_STATES[run.status] || ['unknown', run.status] : []
  const hasSteps = run?.steps?.length > 0
  const formOff = disabled || busy
  // An emptied field would be sent as 0
  const incomplete = [maxTemp, settleMin, sampleMin, ...(isAvalon ? [] : [maxVr])].some((v) => v === '')

  let summary = 'Loading the last run…'
  if (loaded && !run) summary = unreadable ? 'Could not read the last run.' : 'Never run'
  if (run) {
    const original = describeOriginal(run.original, make)
    summary = (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 py-0.5" data-testid="tune-run">
        <StatusBadge status={badge} pulse={active}>{word}</StatusBadge>
        <span className="tabular-nums">{timeText(run, active)}</span>
        <span className="basis-full">
          {outcomeText(run, active)}
          {original !== MISSING && ` Your settings before the run: ${original}.`}
        </span>
      </span>
    )
  }

  const below = (
    <>
      {run?.error && <p className="mt-2 break-words text-sm text-status-critical-fg">{run.error}</p>}
      {run?.restored === false && (
        <p className="mt-2 text-sm text-status-critical-fg" role="alert">
          The original settings could not be restored. Check the miner.
        </p>
      )}
      {panel === 'steps' && hasSteps && (
        <div className="mt-3">
          <TuneSteps run={run} />
        </div>
      )}
      {panel === 'setup' && !active && (
        <div className="mt-3 space-y-4" id="tune-setup">
          <p className="text-sm text-muted-foreground">
            {isAvalon
              ? 'Compares the Low, Mid and High work modes and applies the best one.'
              : 'Steps through your miner’s own frequency and voltage options, from stock upward, and applies the best step.'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="tune-goal" label="Goal">
              <Select id="tune-goal" className={TOUCH} value={goal} onValueChange={setGoal} disabled={formOff}>
                <SelectOption value="hashrate">Most hashrate</SelectOption>
                <SelectOption value="efficiency">Best J/TH</SelectOption>
              </Select>
            </Field>
            <Field id="tune-temp" label="Max chip temperature (°C)">
              <Input id="tune-temp" className={TOUCH} type="number" value={maxTemp} onChange={(e) => setMaxTemp(e.target.value)} disabled={formOff} />
            </Field>
            {!isAvalon && (
              <Field id="tune-vr" label="Max VR temperature (°C)">
                <Input id="tune-vr" className={TOUCH} type="number" value={maxVr} onChange={(e) => setMaxVr(e.target.value)} disabled={formOff} />
              </Field>
            )}
            <Field id="tune-power" label="Max power (W)">
              <Input
                id="tune-power"
                className={TOUCH}
                type="number"
                placeholder={isAvalon ? 'No limit' : 'Miner maximum'}
                value={maxPower}
                onChange={(e) => setMaxPower(e.target.value)}
                disabled={formOff}
              />
            </Field>
          </div>
          <details className="group">
            <summary className="flex h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8">
              <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
              Advanced
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field id="tune-settle" label="Settle time per step (min)">
                <Input id="tune-settle" className={TOUCH} type="number" min="0.5" step="0.5" value={settleMin} onChange={(e) => setSettleMin(e.target.value)} disabled={formOff} />
              </Field>
              <Field id="tune-sample" label="Sample time per step (min)">
                <Input id="tune-sample" className={TOUCH} type="number" min="0.5" step="0.5" value={sampleMin} onChange={(e) => setSampleMin(e.target.value)} disabled={formOff} />
              </Field>
            </div>
          </details>
          <p className="flex gap-2 text-sm" role="note">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning-fg" aria-hidden />
            <span>
              Tuning pushes the hardware harder and can shorten its life. It stays inside the limits you set,
              and your current settings are restored if you cancel or something fails.
            </span>
          </p>
          <div className="flex justify-end">
            <Button className={TOUCH} disabled={formOff || !loaded || incomplete} onClick={() => setConfirm(true)}>
              Start auto-tune
            </Button>
          </div>
        </div>
      )}
    </>
  )

  const toggle = (name) => setPanel((open) => (open === name ? null : name))

  return (
    <>
      <SettingRow label="Auto-tune" hint={summary} below={below}>
        {canRevert && (
          <Button variant="outline" className={`${TOUCH} h-auto sm:h-auto sm:min-h-10 whitespace-normal`} disabled={disabled || busy} onClick={() => post('revert', 'Settings reverted')}>
            Revert to my settings
          </Button>
        )}
        {active && (
          <Button variant="outline" className={TOUCH} disabled={busy || collectorDown || run.status === 'restoring'} onClick={() => post('cancel', 'Cancel requested')}>
            Cancel and restore
          </Button>
        )}
        {!active && hasSteps && (
          <Button variant="ghost" className={TOUCH} aria-expanded={panel === 'steps'} onClick={() => toggle('steps')}>
            {panel === 'steps' ? 'Hide steps' : 'Show steps'}
          </Button>
        )}
        {!active && (
          <Button variant="outline" className={TOUCH} disabled={disabled} aria-expanded={panel === 'setup'} onClick={() => toggle('setup')}>
            {panel === 'setup' ? 'Close' : 'Set up…'}
          </Button>
        )}
      </SettingRow>

      <ConfirmDialog
        onClose={() => setConfirm(false)}
        disabled={disabled}
        confirm={confirm && {
          title: 'Start auto-tune?',
          description: `The miner will change ${isAvalon ? 'its work mode' : 'frequency and voltage'} several times and hash at higher power. Each step takes about ${Number(settleMin) + Number(sampleMin)} minutes. This can shorten hardware life. Stay within what your power supply and cooling support.`,
          label: 'Start tuning',
          run: start,
        }}
      />
    </>
  )
}

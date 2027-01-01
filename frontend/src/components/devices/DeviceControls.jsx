/**
 * Per-device Controls tab: one list of settings, gated by the miner's capabilities.
 * Destructive changes ask for confirmation.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'

import ErrorState from '@/components/feedback/ErrorState'
import Panel from '@/components/layout/Panel'
import SettingRow from '@/components/layout/SettingRow'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { isDeviceOnline, deviceApiPath } from '@/lib/devices'

import AutoTune from './AutoTune'
import ConfirmDialog from './controls/ConfirmDialog'
import FanRow from './controls/FanRow'
import PoolRow from './controls/PoolRow'
import { TOUCH } from './controls/RowActions'
import SelectRow from './controls/SelectRow'
import useMinerState from './controls/useMinerState'

const WORKMODE_OPTIONS = [
  { value: 0, label: 'Low', hint: 'Lowest power / cooler' },
  { value: 1, label: 'Mid', hint: 'Balanced' },
  { value: 2, label: 'High', hint: 'Max hashrate' },
]

const PROFILE_OPTIONS = [
  { value: 'quiet', label: 'Quiet', hint: 'lowest power and noise' },
  { value: 'efficient', label: 'Efficient', hint: 'best J/TH' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'max_hash', label: 'Max hash', hint: 'most hashrate' },
]
const profileLabel = (value) => PROFILE_OPTIONS.find((o) => o.value === value)?.label

const ACTION_NAMES = {
  reboot: 'Reboot',
  fan: 'Fan change',
  frequency: 'Frequency change',
  voltage: 'Voltage change',
  pause: 'Pause',
  resume: 'Resume',
  set_pool: 'Pool change',
  workmode: 'Work mode change',
  profile: 'Tuning profile change',
}

const MINING_STATES = {
  running: 'Running',
  paused: 'Paused',
  idle: 'Not hashing',
  unknown: 'Unknown: the miner reports no hashrate',
}

/** Options the device reports; the current value is kept when it is inside the limits but not listed. */
export function optionsWithCurrent(options, current, min, max) {
  const n = Number(current)
  if (!current || Number.isNaN(n) || options.includes(n) || n < min || n > max) return options
  return [...options, n].sort((a, b) => a - b)
}

function Group({ title, children }) {
  return (
    <Panel>
      <h3 className="pb-2 text-base font-semibold">{title}</h3>
      <div className="border-t">{children}</div>
    </Panel>
  )
}

export default function DeviceControls({ make, deviceId, device }) {
  const online = isDeviceOnline(device)
  const [caps, setCaps] = useState(null)
  const [poolRestarts, setPoolRestarts] = useState(true)
  const [capsError, setCapsError] = useState(false)
  const [capsAttempt, setCapsAttempt] = useState(0)
  const [limits, setLimits] = useState(null)
  const [limitsError, setLimitsError] = useState(null)
  const [busy, setBusy] = useState(null)
  const [tuning, setTuning] = useState(false)
  const [confirm, setConfirm] = useState(null) // { title, description, label, run }
  const { settings, pauseIgnored, loaded, failed, collectorDown, reload, remember: rememberAt, forget } = useMinerState(make, deviceId, device)
  // Readings carry the server time, and the clock of the browser can differ
  const answeredAt = useRef()
  const remember = (key, value) => rememberAt(key, value, answeredAt.current)

  useEffect(() => {
    let cancelled = false
    setCapsError(false)
    api
      .get(`${deviceApiPath(make, deviceId)}/capabilities/`)
      .then((res) => {
        if (cancelled) return
        setCaps(res.data?.capabilities || {})
        setPoolRestarts(res.data?.pool_restarts !== false)
      })
      .catch((err) => {
        console.error(err)
        if (!cancelled) setCapsError(true)
      })
    return () => { cancelled = true }
  }, [make, deviceId, capsAttempt])

  const hasLimits = !!caps?.frequency
  useEffect(() => {
    if (!hasLimits) return undefined
    let cancelled = false
    api
      .get(`${deviceApiPath(make, deviceId)}/limits/`)
      .then((res) => {
        if (!cancelled) {
          setLimits(res.data?.limits || null)
          setLimitsError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLimits(null)
          setLimitsError(err.response?.data?.error || 'Could not read the miner limits')
        }
      })
    return () => { cancelled = true }
  }, [make, deviceId, hasLimits])

  const onTuneChange = useCallback((active) => {
    setTuning(active)
    if (!active) forget()
  }, [forget])

  const disabled = !online || collectorDown || !!busy
  const tunedOff = disabled || tuning

  async function runControl(action, params = {}) {
    setBusy(action)
    try {
      const res = await api.post(`${deviceApiPath(make, deviceId)}/control/`, {
        action,
        params,
      })
      answeredAt.current = Date.parse(res.headers?.date) || undefined
      toast({
        title: `${ACTION_NAMES[action]} succeeded`,
        description: res.data?.message || 'Command sent to miner',
      })
      return true
    } catch (err) {
      const msg =
        err.response?.data?.error ||
        err.response?.data?.detail ||
        err.message ||
        'Control request failed'
      toast({ title: `${ACTION_NAMES[action]} failed`, description: String(msg), variant: 'destructive' })
      return false
    } finally {
      setBusy(null)
    }
  }

  function requestConfirm({ title, description, label, steps, onDone }) {
    setConfirm({
      title,
      description,
      label,
      run: async () => {
        setConfirm(null)
        for (const step of steps) {
          if (!(await runControl(step.action, step.params))) return
          step.then?.()
        }
        onDone?.()
      },
    })
  }

  if (capsError) {
    return (
      <ErrorState
        title="Could not load the controls"
        description="The list of actions for this miner could not be read."
        onRetry={() => setCapsAttempt((n) => n + 1)}
      />
    )
  }

  if (!caps || !loaded) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading controls">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    )
  }

  const c = caps
  const name = device?.device_name || device?.name || deviceId
  const performance = c.fan || c.frequency || c.voltage || c.workmode || c.profile || c.pause || c.resume || c.autotune
  const restart = c.set_pool || c.reboot

  async function applyFan(params) {
    const ok = await runControl('fan', params)
    if (ok) remember('fan', { mode: params.auto ? 'auto' : 'fixed', percent: params.percent ?? null, rpm: null })
    return ok
  }

  const frequencyOptions = limits && optionsWithCurrent(
    limits.frequency_options, settings.frequency, limits.min_frequency, limits.max_frequency,
  ).map((v) => ({ value: v, label: `${v} MHz` }))
  const voltageOptions = limits && optionsWithCurrent(
    limits.voltage_options, settings.voltage, limits.min_voltage, limits.max_voltage,
  ).map((v) => ({ value: v, label: `${v} mV` }))
  const stock = limits?.default_frequency && limits?.default_voltage

  const miningState = settings.mining ?? 'unknown'
  const canResume = miningState === 'paused' || miningState === 'idle'
  const miningAction = canResume ? 'resume' : 'pause'
  async function setMining(action) {
    if (await runControl(action)) remember('mining', action === 'resume' ? 'running' : 'paused')
  }

  const limitsNote = limitsError && <p className="mt-2 text-sm text-status-critical-fg">{limitsError}</p>

  return (
    <div className="space-y-6">
      {!collectorDown && !online && (
        <p className="flex gap-2 rounded-lg border border-status-critical/30 bg-status-critical/10 px-4 py-3 text-sm" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-critical-fg" aria-hidden />
          This miner is offline. Controls are off until it answers again.
        </p>
      )}

      {!performance && !restart ? (
        <p className="text-sm text-muted-foreground">
          No controls available. MinerSentinel cannot change settings on this make or firmware yet.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {collectorDown
            ? 'Controls are off until the data collector answers again.'
            : 'Only actions that this miner supports are shown. Changes are written to Activity.'}
        </p>
      )}

      {failed && (
        <p className="flex flex-wrap items-center gap-2 text-sm" role="alert">
          Could not read the current values.
          <Button variant="outline" className={TOUCH} onClick={reload}>Retry</Button>
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {performance && (
        <Group title="Performance">
          {tuning && (
            <p className="border-b py-3 text-sm text-status-warning-fg" role="status">
              Auto-tune is running: frequency, voltage, work mode, pool and reboot are locked until it ends.
            </p>
          )}
          {c.fan && (
            <FanRow current={settings.fan} min={make === 'avalon' ? 15 : 0} disabled={disabled} onApply={applyFan} />
          )}
          {c.frequency && (
            <SelectRow
              id="frequency"
              label="Frequency"
              name="frequency"
              placeholder="Choose a value…"
              current={settings.frequency}
              options={frequencyOptions}
              disabled={tunedOff}
              hint={(
                <>
                  <span className="tabular-nums">
                    {settings.frequency ? `${settings.frequency} MHz` : 'Not reported by the miner'}
                  </span>
                  {stock && (
                    <span className="block tabular-nums" data-testid="stock-line">
                      Stock: {limits.default_frequency} MHz / {limits.default_voltage} mV
                    </span>
                  )}
                </>
              )}
              actions={stock && (
                <Button
                  variant="ghost"
                  className={TOUCH}
                  disabled={tunedOff}
                  onClick={() =>
                    requestConfirm({
                      title: 'Go back to stock?',
                      description: `Frequency and voltage will be set to ${limits.default_frequency} MHz / ${limits.default_voltage} mV.`,
                      label: 'Set stock values',
                      steps: [
                        {
                          action: 'frequency',
                          params: { mhz: limits.default_frequency },
                          then: () => remember('frequency', limits.default_frequency),
                        },
                        {
                          action: 'voltage',
                          params: { millivolts: limits.default_voltage },
                          then: () => remember('voltage', limits.default_voltage),
                        },
                      ],
                    })
                  }
                >
                  Back to stock
                </Button>
              )}
              onApply={(mhz, done) =>
                requestConfirm({
                  title: `Set frequency to ${mhz} MHz?`,
                  description: 'Overclocking can raise temps and instability. Apply only if you know your chip limits.',
                  label: 'Set frequency',
                  steps: [{ action: 'frequency', params: { mhz }, then: () => remember('frequency', mhz) }],
                  onDone: done,
                })
              }
              below={limitsNote}
            />
          )}
          {c.voltage && (
            <SelectRow
              id="voltage"
              label="Core voltage"
              name="voltage"
              placeholder="Choose a value…"
              current={settings.voltage}
              options={voltageOptions}
              disabled={tunedOff}
              hint={(
                <span className="tabular-nums">
                  {settings.voltage ? `${settings.voltage} mV` : 'Not reported by the miner'}
                </span>
              )}
              onApply={(millivolts, done) =>
                requestConfirm({
                  title: `Set core voltage to ${millivolts} mV?`,
                  description: 'Incorrect voltage can damage hardware. Double-check before applying.',
                  label: 'Set voltage',
                  steps: [{ action: 'voltage', params: { millivolts }, then: () => remember('voltage', millivolts) }],
                  onDone: done,
                })
              }
              below={!c.frequency && limitsNote}
            />
          )}
          {c.workmode && (
            <SelectRow
              id="workmode"
              label="Work mode"
              name="work mode"
              placeholder="Choose a mode…"
              current={settings.workmode}
              options={WORKMODE_OPTIONS.map((o) => ({ value: o.value, label: `${o.label}: ${o.hint.toLowerCase()}` }))}
              disabled={tunedOff}
              hint={WORKMODE_OPTIONS[settings.workmode]?.label ?? 'Not reported by the miner'}
              onApply={(mode, done) => {
                const option = WORKMODE_OPTIONS[mode]
                requestConfirm({
                  title: `Set Avalon workmode to ${option.label}?`,
                  description: `${option.hint}. This changes the miner power profile immediately.`,
                  label: 'Set work mode',
                  steps: [{ action: 'workmode', params: { mode }, then: () => remember('workmode', mode) }],
                  onDone: done,
                })
              }}
            />
          )}
          {c.profile && (
            <SelectRow
              id="profile"
              label="Tuning profile"
              name="tuning profile"
              placeholder="Choose a profile…"
              current={settings.profile}
              options={PROFILE_OPTIONS.map((o) => ({ value: o.value, label: o.hint ? `${o.label}: ${o.hint}` : o.label }))}
              disabled={tunedOff}
              hint={profileLabel(settings.profile)
                ?? 'Not reported: the miner may use its own target, or its tuner is off'}
              onApply={(profile, done) =>
                requestConfirm({
                  title: `Set tuning profile to ${profileLabel(profile)}?`,
                  description: 'The miner changes its power at once and starts its tuning search again. The hashrate will move for a while.',
                  label: 'Set profile',
                  steps: [{ action: 'profile', params: { profile }, then: () => remember('profile', profile) }],
                  onDone: done,
                })
              }
            />
          )}
          {(c.pause || c.resume) && (
            <SettingRow label="Mining" hint={MINING_STATES[miningState]}>
              <div className="flex gap-2">
                {c[miningAction] && (
                  <Button variant="outline" className={TOUCH} disabled={disabled} onClick={() => setMining(miningAction)}>
                    {canResume ? 'Resume' : 'Pause'}
                  </Button>
                )}
                {/* The miner may be paused and still report hashrate, so Resume stays */}
                {pauseIgnored && !canResume && c.resume && (
                  <Button variant="outline" className={TOUCH} disabled={disabled} onClick={() => setMining('resume')}>
                    Resume
                  </Button>
                )}
              </div>
            </SettingRow>
          )}
          {c.autotune && (
            <AutoTune
              make={make}
              deviceId={deviceId}
              disabled={disabled}
              collectorDown={collectorDown}
              onSettingsChanged={onTuneChange}
            />
          )}
        </Group>
      )}

      {restart && (
        <Group title="Restart and pool">
          {c.set_pool && (
            <PoolRow
              current={settings.pool}
              disabled={tunedOff}
              onApply={({ url, user, password }, done) =>
                requestConfirm({
                  title: poolRestarts ? 'Change pool and restart?' : 'Change pool?',
                  description: poolRestarts
                    ? `Primary stratum will become ${url}. Device will reboot.`
                    : `The first pool will become ${url}. The change is applied without a restart. Other pools stay as they are, and the miner can keep using one of them.`,
                  label: 'Change pool',
                  steps: [{
                    action: 'set_pool',
                    params: {
                      stratum_url: url,
                      stratum_user: user,
                      stratum_password: password || undefined,
                      restart: poolRestarts,
                    },
                    then: () => remember('pool', url),
                  }],
                  onDone: done,
                })
              }
            />
          )}
          {c.reboot && (
            <SettingRow label="Reboot" hint="The miner restarts and stops hashing for a short time.">
              <Button
                variant="outline"
                className={TOUCH}
                disabled={tunedOff}
                aria-label="Reboot miner"
                onClick={() =>
                  requestConfirm({
                    title: 'Reboot miner?',
                    description: `${name} will restart and stop hashing briefly.`,
                    label: 'Reboot',
                    steps: [{ action: 'reboot', params: {}, then: forget }],
                  })
                }
              >
                Reboot…
              </Button>
            </SettingRow>
          )}
        </Group>
      )}
      </div>

      <ConfirmDialog
        confirm={confirm}
        onClose={() => setConfirm(null)}
        disabled={disabled}
      />
    </div>
  )
}

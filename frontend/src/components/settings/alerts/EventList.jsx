import Panel from '@/components/layout/Panel'
import SettingRow from '@/components/layout/SettingRow'
import NumberInput from '@/components/settings/NumberInput'
import { LimitInput, MinutesInput, RowSwitch } from '@/components/settings/alerts/inputs'
import { Button } from '@/components/ui/button'

const EVENTS = {
  device_offline: { label: 'Miner offline', text: () => 'A miner stops answering.' },
  device_online: { label: 'Miner back online', text: () => 'An offline miner answers again.' },
  temperature_high: {
    label: 'High temperature',
    text: ({ rule, update, intervalMinutes }) => (
      <>
        Above
        <NumberInput
          as={LimitInput}
          aria-label="High temperature: limit in °C"
          min={40}
          max={120}
          value={rule.threshold_c ?? 80}
          onValue={(threshold_c) => update({ threshold_c })}
          fallback={80}
        />
        °C for
        <MinutesInput
          aria-label="High temperature: duration in minutes"
          polls={rule.duration_polls ?? 2}
          intervalMinutes={intervalMinutes}
          minPolls={1}
          maxPolls={20}
          onPollsChange={(polls) => update({ duration_polls: polls })}
        />
        min.
      </>
    ),
  },
  fan_dead: { label: 'Fan not spinning', text: () => 'The fan stands still while the miner is hashing.' },
  expected_hashrate_drop: {
    label: 'Hashrate below expected',
    text: ({ rule, update }) => (
      <>
        <NumberInput
          as={LimitInput}
          aria-label="Hashrate below expected: percent"
          className="ml-0"
          min={5}
          max={95}
          value={rule.drop_percent ?? 30}
          onValue={(drop_percent) => update({ drop_percent })}
          fallback={30}
        />
        % below expected (Bitaxe only).
      </>
    ),
  },
  hashrate_stagnation: {
    label: 'Hashrate stagnation',
    text: ({ rule, update, intervalMinutes }) => (
      <>
        No change for
        <MinutesInput
          aria-label="Hashrate stagnation: minutes without change"
          polls={rule.threshold_collections ?? 3}
          intervalMinutes={intervalMinutes}
          minPolls={2}
          maxPolls={20}
          onPollsChange={(polls) => update({ threshold_collections: polls })}
        />
        min, within
        <NumberInput
          as={LimitInput}
          aria-label="Hashrate stagnation: tolerance in GH/s"
          min={0}
          step={0.01}
          value={rule.tolerance_ghs ?? 0.1}
          onValue={(tolerance_ghs) => update({ tolerance_ghs })}
          fallback={0}
        />
        GH/s.
      </>
    ),
  },
  auto_restart: {
    label: 'Auto-restart on stagnation',
    text: () => 'Restarts a Bitaxe or Avalon whose hashrate is stuck.',
  },
  best_difficulty: {
    label: 'New best difficulty',
    text: ({ rule, update }) => (
      <>
        A best share beats the old one by
        <NumberInput
          as={LimitInput}
          aria-label="New best difficulty: minimum improvement in percent"
          min={0}
          max={100}
          step={0.5}
          value={rule.min_improvement_percent ?? 5}
          onValue={(min_improvement_percent) => update({ min_improvement_percent })}
          fallback={0}
        />
        %.
      </>
    ),
  },
  block_found: { label: 'Block found', text: () => 'A share reaches the network difficulty.' },
  near_miss: {
    label: 'Near miss',
    text: ({ rule, update }) => (
      <>
        A best share reaches
        <NumberInput
          as={LimitInput}
          aria-label="Near miss: percent of network difficulty"
          min={0.1}
          max={99}
          step={0.1}
          value={rule.percent ?? 10}
          onValue={(percent) => update({ percent })}
          fallback={10}
        />
        % of the network difficulty.
      </>
    ),
  },
  pool_down: {
    label: 'Pool stats unavailable',
    text: ({ rule, update }) => (
      <>
        The pool fetch fails, or no data for
        <NumberInput
          as={LimitInput}
          aria-label="Pool stats unavailable: minutes without data"
          min={5}
          max={1440}
          value={rule.stale_minutes ?? 30}
          onValue={(stale_minutes) => update({ stale_minutes })}
          fallback={30}
          parse={(v) => parseInt(v, 10)}
        />
        min.
      </>
    ),
  },
  collector_down: { label: 'Collector unhealthy', text: () => 'The data collector fails or stops reporting.' },
}

const GROUPS = [
  [
    'Miners',
    [
      'device_offline',
      'device_online',
      'temperature_high',
      'fan_dead',
      'expected_hashrate_drop',
      'hashrate_stagnation',
      'auto_restart',
    ],
  ],
  ['Records', ['best_difficulty', 'block_found', 'near_miss']],
  ['Pool and collector', ['pool_down', 'collector_down']],
]

function defaultRules() {
  const limits = {
    hashrate_stagnation: { threshold_collections: 3, tolerance_ghs: 0.1 },
    best_difficulty: { min_improvement_percent: 5 },
    near_miss: { percent: 10 },
  }
  return Object.fromEntries(
    Object.keys(EVENTS).map((key) => [key, { enabled: key !== 'near_miss', ...limits[key] }]),
  )
}

export default function EventList({ rules, updateRule, onReset, intervalMinutes }) {
  return (
    <Panel aria-labelledby="alerts-events">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="alerts-events" className="text-base font-semibold">What to send</h2>
        <Button type="button" variant="ghost" size="sm" className="-mr-3 h-11 sm:h-8" onClick={() => onReset(defaultRules())}>
          Reset alerts to defaults
        </Button>
      </div>
      {GROUPS.map(([group, keys]) => (
        <div key={group} className="mt-1">
          <h3 className="border-b pb-1 pt-1 text-sm font-medium text-muted-foreground">{group}</h3>
          {keys.map((key) => {
            const rule = rules[key] || { enabled: true }
            const id = `alerts-rule-${key}`
            return (
              <SettingRow
                key={key}
                inline
                className="py-1 sm:py-0.5"
                htmlFor={id}
                label={EVENTS[key].label}
                hint={
                  <span id={`${id}-text`}>
                    {EVENTS[key].text({ rule, intervalMinutes, update: (patch) => updateRule(key, patch) })}
                  </span>
                }
              >
                <RowSwitch
                  id={id}
                  aria-describedby={`${id}-text`}
                  checked={!!rule.enabled}
                  onCheckedChange={(checked) => updateRule(key, { enabled: checked })}
                />
              </SettingRow>
            )
          })}
        </div>
      ))}
    </Panel>
  )
}

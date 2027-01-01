import MinerLink from '@/components/analytics/MinerLink'
import { formatWhen } from '@/components/analytics/luckText'
import Panel from '@/components/layout/Panel'
import { Button } from '@/components/ui/button'
import { MISSING, formatDateTime, formatEfficiency, formatHashrate, formatPercent, formatPower, formatTemp } from '@/lib/formatters'
import { useState } from 'react'

const SHOWN = 4

const KINDS = {
  frequency: ['Frequency', ' MHz'],
  voltage: ['Core voltage', ' mV'],
  firmware: ['Firmware', ''],
  workmode: ['Work mode', ''],
  profile: ['Tuning profile', ''],
  fan: ['Fan', ''],
}

function itemText({ kind, from, to }) {
  const [name, unit] = KINDS[kind]
  if (from == null) return to == null ? `${name} changed` : `${name} set to ${to}${unit}`
  return `${name} ${from} → ${to}${unit}`
}

function sentence(items) {
  const text = items.map(itemText)
  return [text[0], ...text.slice(1).map((t) => t[0].toLowerCase() + t.slice(1))].join(', ')
}

const relative = (before, after) => {
  if (!before || after == null) return null
  const change = (after / before - 1) * 100
  return Math.abs(change) < 0.5 ? 'no change' : `${change > 0 ? '+' : ''}${change.toFixed(0)}%`
}

/** Fewer joules for each terahash is better, so a plain sign would mislead. */
const betterOrWorse = (before, after) => {
  const change = relative(before, after)
  if (!change || change === 'no change') return change
  return `${change.replace(/^[+-]/, '')} ${after < before ? 'better' : 'worse'}`
}

const difference = (unit, digits) => (before, after) => {
  if (before == null || after == null) return null
  const change = Number((after - before).toFixed(digits))
  return change === 0 ? 'no change' : `${change > 0 ? '+' : ''}${change.toFixed(digits)}${unit}`
}

const METRICS = [
  ['Hashrate', 'hashrate_ghs', formatHashrate, relative],
  ['Power', 'power_watts', formatPower, relative],
  ['Efficiency', 'efficiency_j_per_th', formatEfficiency, betterOrWorse],
  ['Temperature', 'temperature_c', (v) => formatTemp(v, 1), difference(' °C', 1)],
  ['Rejected shares', 'rejected_percent', (v) => formatPercent(v, 2), difference(' points', 2)],
]

function Comparison({ before, after }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3">
      {METRICS.map(([label, key, format, change]) => (
        <div key={key}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm font-medium tabular-metrics">{change(before[key], after[key]) ?? MISSING}</dd>
          <dd className="text-sm text-muted-foreground tabular-metrics">
            {before[key] == null && after[key] == null ? 'Not reported' : `${format(before[key])} → ${format(after[key])}`}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function result({ before, after, measuring }) {
  if (before && after) return <Comparison before={before} after={after} />
  const text = measuring
    ? 'Still measuring. The result shows after about 7 hours of mining.'
    : `Not enough readings ${before ? 'after' : 'before'} this change for a comparison.`
  return <p className="text-sm text-muted-foreground">{text}</p>
}

export default function SettingChanges({ changes }) {
  const [all, setAll] = useState(false)
  const shown = all ? changes : changes.slice(0, SHOWN)
  return (
    <Panel aria-labelledby="changes-heading">
      <h2 id="changes-heading" className="text-base font-semibold">Before and after a change</h2>
      <p className="text-sm text-muted-foreground">
        {changes.length
          ? 'Averages while the miner was hashing: up to 7 days on each side, without the first hour. A warmer or colder room changes the temperature too.'
          : 'No change of frequency, core voltage, fan, work mode, tuning profile or firmware in the last 90 days.'}
      </p>
      {shown.length > 0 && (
        <ul className="mt-3 divide-y border-t">
          {shown.map((change) => (
            <li key={`${change.make}-${change.device_id}-${change.at}`} className="space-y-3 py-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <MinerLink miner={change} />
                <time dateTime={change.at} title={formatDateTime(change.at)} className="text-xs text-muted-foreground">
                  {formatWhen(change.at)}
                </time>
              </div>
              <p className="break-words text-sm font-medium">{sentence(change.items)}</p>
              {result(change)}
            </li>
          ))}
        </ul>
      )}
      {!all && changes.length > SHOWN && (
        <Button variant="ghost" className="-ml-4" onClick={() => setAll(true)}>
          Show all {changes.length}
        </Button>
      )}
    </Panel>
  )
}

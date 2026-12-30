import { deletedNote } from '@/components/analytics/deletedNote'
import MinerLink from '@/components/analytics/MinerLink'
import MinerLossDialog from '@/components/analytics/MinerLossDialog'
import { LOW_FROM, SHOWN_FROM, TONES, barHeight, cellName, cellText, share, tone } from '@/components/analytics/lossCells'
import Panel from '@/components/layout/Panel'
import { formatDate, formatHashrate } from '@/lib/formatters'
import { cn } from '@/lib/utils'

function Cells({ miner, starts, unit, end, rangeLabel }) {
  const known = miner.cells.flatMap((cell, i) => (cell ? [[cell.reached_percent, i]] : []))
  const worst = known.reduce((low, next) => (next[0] < low[0] ? next : low), known[0])
  const label = worst
    ? `Lowest: ${cellName(starts[worst[1]], unit)}, ${cellText(miner.cells[worst[1]])}`
    : 'No data'
  return (
    <MinerLossDialog
      miner={miner}
      starts={starts}
      unit={unit}
      end={end}
      rangeLabel={rangeLabel}
      label={`Details of ${miner.name}. ${label}`}
    >
        <span className="flex h-8 w-full gap-px sm:gap-0.5">
          {miner.cells.map((cell, i) => (
            <span
              key={starts[i]}
              title={`${cellName(starts[i], unit)}: ${cellText(cell)}`}
              className={cn('flex min-w-0 flex-1 items-end rounded-sm', cell ? 'bg-muted' : 'border border-dashed')}
            >
              {cell && (
                <span
                  className={cn('block w-full rounded-sm', TONES[tone(cell.reached_percent)])}
                  style={{ height: barHeight(cell.reached_percent) }}
                />
              )}
            </span>
          ))}
        </span>
    </MinerLossDialog>
  )
}

function Lost({ miner }) {
  if (miner.reached_percent == null) return null
  const parts = [
    miner.offline_percent >= SHOWN_FROM && `${share(miner.offline_percent)} offline`,
    miner.slow_percent >= SHOWN_FROM && `${share(miner.slow_percent)} slow`,
  ].filter(Boolean)
  return (
    <span className="block text-sm text-muted-foreground">
      {parts.length ? `Lost: ${parts.join(', ')}` : 'Normal'}
    </span>
  )
}

const lost = (miner) => miner.offline_percent + miner.slow_percent

function headline(miners, judged, below) {
  const only = miners.length === 1
  if (judged.length === 0) return `Not enough readings yet to judge your ${only ? 'miner' : 'miners'}`
  if (below.length > 0) {
    return only
      ? `Your miner reached ${share(judged[0].reached_percent)} of its normal hashrate`
      : `${below.length} of ${miners.length} miners ran below their normal hashrate`
  }
  if (judged.length < miners.length) {
    return `${judged.length} of ${miners.length} miners ran at their normal hashrate`
  }
  if (judged.some((m) => lost(m) >= SHOWN_FROM)) {
    return `${only ? 'Your miner lost less' : 'No miner lost more'} than ${LOW_FROM}% of its hashrate`
  }
  return only ? 'Your miner ran at its normal hashrate' : 'All miners ran at their normal hashrate'
}

function summary(fleet, miners, judged, below) {
  const unjudged = miners.length - judged.length
  return [
    judged.length > 1 && below.length > 0 &&
      `${unjudged ? `${judged.length} miners` : 'All miners'} together reached ${share(fleet.reached_percent)} of their normal hashrate.`,
    unjudged > 0 &&
      `${unjudged} ${unjudged === 1 ? 'miner has' : 'miners have'} too few readings: a miner that does not report an expected hashrate needs 3 days.`,
  ].filter(Boolean)
}

const UNIT_TEXT = { day: 'one day', week: 'one week' }

const barText = (unit, hours) => (unit === 'hour' ? (hours > 1 ? `${hours} hours` : 'one hour') : UNIT_TEXT[unit])

export default function LostHashrate({ data, rangeLabel }) {
  const { fleet, miners, cells, cell_unit: unit } = data
  const usual = miners.filter((m) => m.normal_source === 'usual')
  const judged = miners.filter((m) => m.reached_percent != null)
  const below = judged.filter((m) => lost(m) >= LOW_FROM)
  const text = summary(fleet, miners, judged, below)

  return (
    <Panel aria-labelledby="lost-heading">
      <h2 id="lost-heading" className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
        {headline(miners, judged, below)}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {[`${rangeLabel}.`, deletedNote(data.history_days), ...text].filter(Boolean).join(' ')}
      </p>

      {miners.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No miner is enabled.</p>
      ) : (
        <ul className="mt-4 divide-y border-t">
          {miners.map((miner) => (
            <li
              key={`${miner.make}-${miner.device_id}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_13rem]"
            >
              <MinerLink miner={miner} />
              <div className="order-last col-span-2 lg:order-none lg:col-span-1">
                <Cells miner={miner} starts={cells} unit={unit} end={data.to} rangeLabel={rangeLabel} />
              </div>
              <p className="text-right text-sm font-medium tabular-metrics">
                {miner.reached_percent == null ? (
                  <span className="font-normal text-muted-foreground">Not enough readings</span>
                ) : (
                  <>
                    {share(miner.reached_percent)}
                    <span className="font-normal text-muted-foreground"> of {formatHashrate(miner.normal_ghs)}</span>
                  </>
                )}
                <Lost miner={miner} />
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
        <span>
          Each bar is {barText(unit, data.cell_hours)}, from {cellName(cells[0], unit).replace(/^Week from /, '')} to{' '}
          {unit === 'hour' ? cellName(data.to, unit) : formatDate(data.to)}. A full bar is the normal hashrate.
        </span>
        {[['good', '95% or more'], ['low', '80 to 95%'], ['bad', 'below 80%']].map(([key, label]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className={cn('h-2.5 w-2.5 rounded-sm', TONES[key])} aria-hidden />
            {label}
          </span>
        ))}
      </div>
      {usual.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {usual.map((m) => m.name).join(', ')}: compared with {usual.length === 1 ? 'its' : 'their'} own usual hashrate,
          because {usual.length === 1 ? 'it does' : 'they do'} not report an expected one.
        </p>
      )}
    </Panel>
  )
}

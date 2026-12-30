import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  SHOWN_FROM,
  TONES,
  barHeight,
  cellName,
  cellText,
  lossPeriods,
  periodText,
  share,
  tone,
} from '@/components/analytics/lossCells'
import MakeBadge from '@/components/devices/MakeBadge'
import StatLine from '@/components/metrics/StatLine'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { deviceDetailPath } from '@/lib/devices'
import { formatHashrate } from '@/lib/formatters'
import { cn } from '@/lib/utils'

const MAX_PERIODS = 5

const CAUSES = {
  offline: { name: 'Offline', dot: 'bg-status-critical' },
  slow: { name: 'Running slow', dot: 'bg-status-warning' },
}

function Bars({ cells, starts, unit, selected, onSelect }) {
  const ref = useRef(null)
  const last = cells.length - 1
  const select = (index) => onSelect(Math.max(0, Math.min(last, index)))
  const fromPointer = (event) => {
    const box = ref.current.getBoundingClientRect()
    if (box.width) select(Math.floor(((event.clientX - box.left) / box.width) * cells.length))
  }
  const onKeyDown = (event) => {
    const next = {
      ArrowLeft: selected - 1, ArrowDown: selected - 1, ArrowRight: selected + 1, ArrowUp: selected + 1,
      Home: 0, End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    select(next)
  }
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Time"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={selected}
      aria-valuetext={`${cellName(starts[selected], unit)}: ${cellText(cells[selected])}`}
      onKeyDown={onKeyDown}
      onPointerMove={fromPointer}
      onPointerDown={fromPointer}
      className="flex h-28 touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
    >
      {cells.map((cell, i) => (
        <div key={starts[i]} className="flex min-w-0 flex-1 px-px">
          <div
            className={cn(
              'flex w-full items-end overflow-hidden rounded-sm',
              cell ? 'bg-muted' : 'border border-dashed',
              i === selected && 'ring-2 ring-foreground',
            )}
          >
            {cell && (
              <div
                className={cn('w-full', TONES[tone(cell.reached_percent)])}
                style={{ height: barHeight(cell.reached_percent) }}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function Details({ miner, starts: allStarts, unit, end }) {
  const first = Math.max(0, miner.cells.findIndex(Boolean))
  const cells = miner.cells.slice(first)
  const starts = allStarts.slice(first)
  const periods = lossPeriods(cells)
  const biggest = [...periods].sort((a, b) => b.percent * (b.to - b.from + 1) - a.percent * (a.to - a.from + 1))
  const shown = periods.filter((p) => biggest.indexOf(p) < MAX_PERIODS)
  const [selected, setSelected] = useState(biggest[0]?.from ?? cells.length - 1)
  const part = (value) => ({ value: share(value), tone: value < SHOWN_FROM ? 'text-muted-foreground' : undefined })

  return (
    <>
      <StatLine
        showLabels
        className="grid-cols-3 gap-x-4 sm:gap-x-12"
        items={[
          { label: 'Reached', value: share(miner.reached_percent) },
          { label: 'Lost offline', ...part(miner.offline_percent) },
          { label: 'Lost running slow', ...part(miner.slow_percent) },
        ]}
      />
      <div>
        <p className="mb-3 text-sm">
          <span className="text-muted-foreground">{cellName(starts[selected], unit)}: </span>
          <span className="font-medium tabular-metrics">{cellText(cells[selected])}</span>
        </p>
        <Bars cells={cells} starts={starts} unit={unit} selected={selected} onSelect={setSelected} />
        <div className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground">
          <span>{cellName(starts[0], unit)}{first > 0 && ', first reading'}</span>
          <span>{cellName(end, unit === 'hour' ? 'hour' : 'day')}</span>
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold">When it lost hashrate</h3>
        {periods.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">It was never offline and never clearly slower than normal.</p>
        ) : (
          <ul className="mt-2 divide-y border-y text-sm">
            {shown.map((period) => (
              <li key={period.from} className="flex items-center justify-between gap-4 py-2.5">
                <span>{periodText(period, starts, unit, end)}</span>
                <span className="flex shrink-0 items-center gap-2 tabular-metrics">
                  <span className={cn('h-2 w-2 rounded-full', CAUSES[period.cause].dot)} aria-hidden />
                  {CAUSES[period.cause].name}, {share(period.percent)} lost
                </span>
              </li>
            ))}
          </ul>
        )}
        {periods.length > shown.length && (
          <p className="mt-2 text-xs text-muted-foreground">
            The {shown.length} largest of {periods.length} periods.
          </p>
        )}
      </div>
    </>
  )
}

/** The bars of a miner open what was lost and when. */
export default function MinerLossDialog({ miner, starts, unit, end, rangeLabel, label, children }) {
  const contentRef = useRef(null)
  return (
    <Dialog>
      <DialogTrigger
        aria-label={label}
        className="flex h-11 w-full items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8"
      >
        {children}
      </DialogTrigger>
      <DialogContent
        ref={contentRef}
        className="gap-6 outline-none sm:max-w-xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          contentRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 text-xl">
            {miner.name}
            <MakeBadge make={miner.make} />
          </DialogTitle>
          <DialogDescription>
            {rangeLabel}
            {miner.normal_ghs != null &&
              `, compared with ${miner.normal_source === 'usual' ? 'its usual' : 'the expected'} ${formatHashrate(miner.normal_ghs)}`}
          </DialogDescription>
        </DialogHeader>
        {miner.reached_percent == null ? (
          <p className="text-sm text-muted-foreground">Not enough readings to judge this miner.</p>
        ) : (
          <Details miner={miner} starts={starts} unit={unit} end={end} />
        )}
        <Button asChild variant="outline" className="sm:justify-self-end">
          <Link to={deviceDetailPath(miner.make, miner.device_id)}>Open miner page</Link>
        </Button>
      </DialogContent>
    </Dialog>
  )
}

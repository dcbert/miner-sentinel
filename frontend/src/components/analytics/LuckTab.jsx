import Panel from '@/components/layout/Panel'
import { BLOCKS_PER_DAY } from '@/components/analytics/assumptions'
import { beatChance, formatWait, formatWords, formatWhen, periodOdds, secondsToBeat, yearSentence } from '@/components/analytics/luckText'
import MetricChart from '@/components/charts/MetricChart'
import MakeBadge from '@/components/devices/MakeBadge'
import MetricInfo from '@/components/metrics/MetricInfo'
import StatLine from '@/components/metrics/StatLine'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatDifficulty, formatHashrate, formatMoney } from '@/lib/formatters'
import { useState } from 'react'

const HISTORY_SERIES = [
  { key: 'best', name: 'Best share', metric: 'shares', step: true, format: formatDifficulty },
]

const PERIODS = [
  ['Per block (10 minutes)', 1],
  ['Per day', BLOCKS_PER_DAY],
  ['Per month', (BLOCKS_PER_DAY * 365) / 12],
  ['Per year', BLOCKS_PER_DAY * 365],
]

const WINDOWS = [
  ['Within 1 hour', 3600],
  ['Within 24 hours', 86400],
  ['Within 7 days', 7 * 86400],
]

const SHARES_SHOWN = 5

function leadText(perBlock, hashrate, fleet, hasNetwork) {
  if (fleet?.enabled === 0) return 'No data yet. Add a miner to see your odds.'
  if (hashrate === 0 || (hashrate == null && fleet?.online === 0)) {
    return 'No miner is hashing, so there is no chance of a block right now'
  }
  if (hashrate == null) return 'No data yet. Odds show after a miner reports a hashrate.'
  if (!hasNetwork) return 'Block odds are not known yet'
  return yearSentence(perBlock)
}

function BlockOdds({ hashrate, fleet, assumptions }) {
  const { networkHashrateEhs, blockRewardBtc, btcPrice } = assumptions
  const hasNetwork = networkHashrateEhs !== null
  const perBlock = hasNetwork && hashrate > 0 ? hashrate / 1e9 / networkHashrateEhs : null

  return (
    <Panel aria-label="Block odds" className="space-y-4">
      <div className="space-y-2">
        <h2 className="text-balance text-3xl font-semibold leading-tight tracking-tight">
          {leadText(perBlock, hashrate, fleet, hasNetwork)}
        </h2>
        {hashrate > 0 && (
          <p className="text-sm text-muted-foreground">
            At {formatHashrate(hashrate)}
            <MetricInfo metric="onlineHashrate" />
            {perBlock === null
              ? '. Block odds need the network hashrate.'
              : ` the average wait for a block is ${formatWait(600 / perBlock)}.`}
            {perBlock !== null && btcPrice !== null &&
              ` A block pays about ${formatMoney(blockRewardBtc * btcPrice, 'USD', { decimals: 0 })} plus fees.`}
          </p>
        )}
      </div>

      {perBlock !== null && (
        <Table aria-label="Chance to find a block">
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 px-0 sm:h-9 sm:px-0 sm:text-xs">Time</TableHead>
              <TableHead className="h-9 px-0 text-right sm:h-9 sm:px-0 sm:text-xs">Chance to find a block</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PERIODS.map(([label, blocks]) => (
              <TableRow key={label}>
                <TableCell className="px-0 py-3 text-sm sm:px-0">{label}</TableCell>
                <TableCell className="px-0 py-3 text-right text-sm font-medium tabular-metrics sm:px-0">
                  {periodOdds(perBlock, blocks)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  )
}

function BestShare({ prediction, record, hashrate }) {
  const difficulty = prediction.all_time_best_difficulty
  const heading = (
    <h3 className="text-base font-semibold">
      Your best share
      <MetricInfo metric="bestShare" />
    </h3>
  )
  if (!(difficulty > 0)) {
    return (
      <Panel className="space-y-2">
        {heading}
        <p className="text-sm text-muted-foreground">No best share yet. It shows after a miner reports one.</p>
      </Panel>
    )
  }

  const expected = hashrate > 0 ? secondsToBeat(difficulty, hashrate) : null
  const wait = expected === null ? null : formatWait(expected)
  const items = [
    { label: 'Difficulty', value: formatDifficulty(difficulty) },
    { label: 'Found', value: formatWhen(record?.timestamp || prediction.all_time_best_timestamp) },
    ...(record?.device_name ? [{ label: 'By', value: record.device_name }] : []),
    ...(wait ? [{ label: 'Next best expected in', value: wait.replace(/^about/, 'About') }] : []),
  ]

  return (
    <Panel className="space-y-4">
      {heading}
      <StatLine items={items} showLabels />
      {expected !== null && (
        <>
          <div className="space-y-2">
            <h4 className="text-sm font-medium">Chance to beat it</h4>
            <StatLine
              showLabels
              items={WINDOWS.map(([label, seconds]) => ({ label, value: beatChance(seconds, expected) }))}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            How it works: each hash has a 1 in ({formatDifficulty(difficulty)} × 4.3 billion) chance of beating your
            best. Your miners make about {formatWords(hashrate * 1e9 * 3600)} hashes an hour.
          </p>
        </>
      )}
    </Panel>
  )
}

function NextShares({ shares }) {
  const [showAll, setShowAll] = useState(false)
  if (shares.length === 0) return null
  const rows = showAll ? shares : shares.slice(0, SHARES_SHOWN)

  return (
    <Panel className="space-y-2">
      <h3 className="text-base font-semibold">Next best shares</h3>
      <Table aria-label="Next best shares">
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 px-0 sm:h-9 sm:px-0 sm:text-xs">Miner</TableHead>
            <TableHead className="h-9 text-right sm:h-9 sm:text-xs">Difficulty</TableHead>
            <TableHead className="h-9 px-0 text-right sm:h-9 sm:px-0 sm:text-xs">Found</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((share) => (
            <TableRow key={`${share.device_name}-${share.difficulty}`}>
              <TableCell className="px-0 py-3 text-sm sm:px-0">
                <span className="flex items-center gap-2">
                  {share.device_name || 'Unknown'}
                  <MakeBadge make={share.make} className="hidden sm:inline-flex" />
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap py-3 text-right text-sm font-medium tabular-metrics">
                {formatDifficulty(share.difficulty)}
              </TableCell>
              <TableCell className="whitespace-nowrap px-0 py-3 text-right text-sm text-muted-foreground sm:px-0">
                {formatDate(share.timestamp)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {shares.length > SHARES_SHOWN && (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 h-11 sm:h-9"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? 'Show fewer' : `Show all ${shares.length}`}
        </Button>
      )}
    </Panel>
  )
}

/** A daily line of the record is flat unless the record moved, so it is drawn only then. */
function BestShareHistory({ dailyBests, foundAt, range }) {
  let best = 0
  const data = dailyBests.map((item) => {
    best = Math.max(best, item.best_difficulty || 0)
    return { date: item.date, best: best || null }
  })
  const first = data.find((row) => row.best)
  if (!first) return null
  const improved = best > first.best && !(new Date(foundAt) < range?.from)
  const period = range?.label ? `the ${range.label.toLowerCase()}` : 'the chosen range'

  if (!improved) return <p className="text-sm text-muted-foreground">No new best share in {period}.</p>

  return (
    <Panel className="space-y-2">
      <h3 className="text-base font-semibold">Best share over time</h3>
      <div className="h-56 sm:h-64">
        <MetricChart data={data} series={HISTORY_SERIES} xKey="date" rangeHours={range?.hours} />
      </div>
    </Panel>
  )
}

export default function LuckTab({ prediction, topShares, fleet, range, assumptions }) {
  const hashrate = fleet ? fleet.hashrate_ghs : prediction.current_hashrate_ghs
  const record = topShares.find((share) => share.difficulty >= prediction.all_time_best_difficulty)

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="space-y-6">
        <BlockOdds hashrate={hashrate} fleet={fleet} assumptions={assumptions} />
        <BestShareHistory
          dailyBests={prediction.daily_best_shares || []}
          foundAt={record?.timestamp || prediction.all_time_best_timestamp}
          range={range}
        />
      </div>
      <div className="space-y-6">
        <BestShare prediction={prediction} record={record} hashrate={hashrate} />
        <NextShares shares={topShares.filter((share) => share !== record)} />
      </div>
    </div>
  )
}

import { deletedNote } from '@/components/analytics/deletedNote'
import MinerLink from '@/components/analytics/MinerLink'
import useAnalyticsPart from '@/components/analytics/useAnalyticsPart'
import ErrorState from '@/components/feedback/ErrorState'
import Panel from '@/components/layout/Panel'
import StatLine from '@/components/metrics/StatLine'
import { Skeleton } from '@/components/ui/skeleton'
import { formatEnergy, formatMoney, formatPercent } from '@/lib/formatters'

const energy = (kwh) => formatEnergy(kwh, kwh < 100 ? 1 : 0)

function compared(now, before) {
  if (!before) return null
  const change = (now / before - 1) * 100
  if (Math.abs(change) < 0.5) return 'Same as the period before'
  return `${formatPercent(Math.abs(change), 0)} ${change > 0 ? 'more' : 'less'} than the period before`
}

/** Energy from the readings of the range, not from the power drawn now. */
export default function EnergyUsed({ range, refreshKey }) {
  const { data, failed, retry } = useAnalyticsPart('/api/analytics/energy/', range, refreshKey)
  if (failed) return <ErrorState title="Could not load the energy used" description="Try again." onRetry={retry} />
  if (!data) return <Skeleton className="h-48" aria-busy="true" aria-label="Loading" />

  const { used, previous, second_rate: second, currency, miners } = data
  const partial = data.measured_percent < 95
  const silent = data.without_power ?? []

  return (
    <Panel aria-labelledby="used-heading" className="space-y-4">
      <div>
        <h3 id="used-heading" className="text-base font-semibold">Energy used</h3>
        <p className="text-sm text-muted-foreground">
          {range.label}, measured. A miner that was offline counts as using nothing.
          {data.history_days && ` ${deletedNote(data.history_days)}`}
          {partial && used && ` There are readings for ${formatPercent(data.measured_percent, 0)} of this time, so the real use can be higher.`}
        </p>
      </div>
      {!used ? (
        <p className="text-sm text-muted-foreground">No power readings in this range.</p>
      ) : (
        <>
          <StatLine
            showLabels
            items={[
              { label: 'Energy', value: energy(used.kwh), note: compared(used.kwh, previous?.kwh) },
              { label: 'Cost', value: formatMoney(used.cost, currency), note: previous && `Before: ${formatMoney(previous.cost, currency)}` },
              ...(second
                ? [{
                    label: `At the second price (${second.start} to ${second.end})`,
                    value: energy(second.kwh),
                    note: formatMoney(second.cost, currency),
                  }]
                : []),
            ]}
          />
          <ul className="divide-y border-t text-sm">
            {miners.map((miner) => (
              <li key={`${miner.make}-${miner.device_id}`} className="flex items-center justify-between gap-4 py-2.5">
                <MinerLink miner={miner} />
                <span className="shrink-0 text-right tabular-metrics">
                  <span className="font-medium">{energy(miner.kwh)}</span>
                  <span className="ml-3 inline-block min-w-16 text-muted-foreground">{formatMoney(miner.cost, currency)}</span>
                  <span className="ml-3 hidden min-w-10 text-muted-foreground sm:inline-block">
                    {used.kwh > 0 && formatPercent((miner.kwh / used.kwh) * 100, 0)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {silent.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Not included, because {silent.length === 1 ? 'it reports' : 'they report'} no power: {silent.join(', ')}.
            </p>
          )}
        </>
      )}
    </Panel>
  )
}

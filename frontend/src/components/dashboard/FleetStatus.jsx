import Panel from '@/components/layout/Panel'
import MetricInfo from '@/components/metrics/MetricInfo'
import Sparkline from '@/components/miners/Sparkline'
import {
  formatDateTime,
  formatDifficulty,
  formatEfficiency,
  formatHashrate,
  formatMoney,
  formatPercent,
  formatPower,
  formatTime,
} from '@/lib/formatters'
import { bestShareDisplay } from '@/lib/metrics'
import { cn } from '@/lib/utils'
import { Link } from 'react-router-dom'

const DAY_MS = 24 * 60 * 60 * 1000

const readingTime = (at) =>
  Date.now() - new Date(at).getTime() < DAY_MS ? formatTime(at) : formatDateTime(at)

function StatCard({ label, info, value, note, trend, className }) {
  return (
    <Panel as="div" className={cn('flex flex-col p-4 sm:p-5', className)}>
      <dt className="text-sm text-muted-foreground">
        {label}
        {info && <MetricInfo metric={info} />}
      </dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-metrics">{value}</dd>
      {note && <dd className="mt-1 text-sm text-muted-foreground">{note}</dd>}
      {trend && (
        <dd className="mt-auto pt-3">
          <Sparkline values={trend.values} width={240} height={32} color={trend.color} className="h-8 w-full" stretch />
        </dd>
      )}
    </Panel>
  )
}

/** The answer of the page: how many miners are online, then the fleet numbers. */
export default function FleetStatus({ summary, bestShare, trends, showTime = true }) {
  const { fleet, newest_sample_at: newest } = summary
  const { enabled, online, disabled, hashrate_ghs: hashrate, expected_hashrate_ghs: expected } = fleet
  const cost = fleet.energy_cost_per_day
  const pool = bestShare?.device?.difficulty && bestShare?.pool?.difficulty
  const hashrates = (trends?.hourly_hashrate || []).map((row) => row.hashrate_ghs)
  const powers = (trends?.hourly_hardware || []).map((row) => row.power_watts)

  return (
    <section aria-label="Fleet status">
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6 xl:grid-cols-5">
        <StatCard
          className="col-span-2 lg:col-span-3 xl:col-span-1"
          label="Miners"
          value={
            <Link
              to={fleet.offline > 0 ? '/mining?status=offline' : '/mining'}
              className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {enabled === 0 ? 'None enabled' : `${online} of ${enabled} online`}
            </Link>
          }
          note={[
            showTime && (newest ? `Data from ${readingTime(newest)}` : 'No readings yet'),
            disabled > 0 && `${disabled} disabled`,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <StatCard
          className="lg:col-span-3 xl:col-span-1"
          label="Hashrate"
          info="hashrate"
          value={formatHashrate(hashrate)}
          note={hashrate != null && expected > 0 && `${formatPercent((hashrate / expected) * 100, 0)} of expected`}
          trend={{ values: hashrates, color: 'var(--metric-hashrate)' }}
        />
        <StatCard
          className="lg:col-span-2 xl:col-span-1"
          label="Power"
          value={formatPower(fleet.power_watts)}
          note={cost != null && `${formatMoney(cost, fleet.energy_currency)} a day`}
          trend={{ values: powers, color: 'var(--metric-power)' }}
        />
        <StatCard
          className="lg:col-span-2 xl:col-span-1"
          label="Efficiency"
          info="efficiency"
          value={formatEfficiency(fleet.efficiency_j_per_th)}
          note="Lower is better"
        />
        <StatCard
          className="lg:col-span-2 xl:col-span-1"
          label="Best share"
          info="bestShare"
          value={bestShare === undefined ? '—' : bestShareDisplay(bestShare).value}
          note={pool ? `Pool: ${formatDifficulty(pool)}` : null}
        />
      </dl>
    </section>
  )
}

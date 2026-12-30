import HardwareHealthChart from '@/components/dashboard/HardwareHealthChart'
import MiningPerformanceChart from '@/components/dashboard/MiningPerformanceChart'
import Panel from '@/components/layout/Panel'
import { formatDifficulty, formatHashrate, formatNumber, formatPercent, formatShares, formatTemp } from '@/lib/formatters'
import { cn } from '@/lib/utils'

function ChartPanel({ title, className, children }) {
  return (
    <Panel className={cn('flex flex-col', className)}>
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      <div className="min-h-[220px] flex-1 sm:min-h-[280px]">{children}</div>
    </Panel>
  )
}

export function HashratePanel({ analytics, range, incidents, className }) {
  const trends = analytics.trends || {}
  return (
    <ChartPanel title="Hashrate" className={className}>
      <MiningPerformanceChart
        data={trends.hourly_hashrate || []}
        rangeHours={range.hours}
        incidents={incidents}
        bucketHours={trends.bucket_hours}
      />
    </ChartPanel>
  )
}

export function TemperaturePanel({ analytics, range, className }) {
  const trends = analytics.trends || {}
  return (
    <ChartPanel title="Temperature and power" className={className}>
      <HardwareHealthChart
        data={trends.hourly_hardware || []}
        rangeHours={range.hours}
        bucketHours={trends.bucket_hours}
      />
    </ChartPanel>
  )
}

export function PeriodPanel({ analytics, range, className }) {
  const { mining = {}, hardware = {}, pool = {} } = analytics
  const rows = [
    ['Average hashrate', mining.period?.avg_hashrate_ghs, formatHashrate],
    ['Highest hashrate', mining.period?.fleet_peak_hashrate_ghs, formatHashrate],
    ['Hashrate stability', mining.period?.hashrate_stability, (v) => formatPercent(v, 0)],
    ['Average temperature', hardware.period?.avg_temperature_c, (v) => formatTemp(v, 1)],
    ['Highest temperature', hardware.period?.max_temperature_c, (v) => formatTemp(v, 1)],
    ['Shares an hour', mining.efficiency?.shares_per_hour, formatShares],
    ['Best share', mining.period?.best_share_difficulty, formatDifficulty],
    ['Pool hashrate, average', pool.performance?.avg_hashrate_ghs, formatHashrate],
  ].filter(([, value]) => value != null)
  const accepted = mining.current?.acceptance_rate
  const workers = pool.current?.workers

  return (
    <Panel className={className}>
      <h2 className="text-base font-semibold">{range.label}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No data in this range.</p>
      ) : (
        <dl className="mt-2 divide-y text-sm">
          {rows.map(([label, value, format]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-metrics">{format(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {(accepted != null || workers > 0) && (
        <p className="mt-2 border-t pt-3 text-sm text-muted-foreground">
          {[
            accepted != null && `${formatPercent(accepted)} of all shares accepted.`,
            workers > 0 && `${formatNumber(workers)} ${workers === 1 ? 'worker' : 'workers'} on the pool.`,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
    </Panel>
  )
}

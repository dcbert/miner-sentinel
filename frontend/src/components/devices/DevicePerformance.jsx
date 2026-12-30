import MetricChart from '@/components/charts/MetricChart'
import { formatTempTick } from '@/components/charts/chartUtils'
import DeviceSection from '@/components/devices/DeviceSection'
import MetricInfo from '@/components/metrics/MetricInfo'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { bucketFields } from '@/lib/chartBuckets'
import { formatDifficulty, formatHashrate, formatNumber, formatPercent, formatPower, formatTemp } from '@/lib/formatters'
import { formatRangeWindow } from '@/lib/timeRange'

const HASHRATE_SERIES = [
  { key: 'hashrate', name: 'Hashrate', metric: 'hashrate', type: 'area', format: formatHashrate },
]
const TEMPERATURE_SERIES = [
  { key: 'temperature', name: 'Temperature', metric: 'temperature', format: (v) => formatTemp(v, 1), tickFormat: formatTempTick },
]
const POWER_SERIES = [{ key: 'power', name: 'Power', metric: 'power', format: formatPower }]

function ChartCard({ title, data, series, range, height, bucketHours, emptyText, className, expected, limit }) {
  return (
    <Card className={className}>
      <CardHeader className="pb-2 sm:pb-2">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {data.length > 0 ? (
          <MetricChart
            data={data}
            series={series}
            rangeHours={range.hours}
            height={height}
            bucketHours={bucketHours}
            expected={expected}
            limit={limit}
          />
        ) : (
          <p className="flex items-center justify-center text-center text-sm text-muted-foreground" style={{ height }}>
            {emptyText}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export default function DevicePerformance({ data, range, offline, temperatureLimit }) {
  const { latest_mining: mining, best_share: bestShare, bucket_hours: bucketHours, latest_system: system } = data
  const hashrate = (data.hashrate_trend_24h || []).map((stat) => ({
    time: stat.recorded_at,
    hashrate: stat.hashrate_ghs ?? null,
    shares_accepted: stat.shares_accepted,
    ...bucketFields(stat, { hashrate: 'hashrate_ghs' }),
  }))
  const hardware = (data.temperature_trend_24h || []).map((log) => ({
    time: log.recorded_at,
    temperature: log.temperature_c ?? null,
    power: log.power_watts ?? null,
    fan_speed: log.fan_speed_rpm ?? null,
    ...bucketFields(log, { temperature: 'temperature_c', power: 'power_watts' }),
  }))
  const emptyText = offline ? 'No samples in this range (miner offline)' : 'No data in this range'
  const chart = { range, bucketHours, emptyText }

  const accepted = mining?.shares_accepted
  const rejected = mining?.shares_rejected
  const acceptance = accepted != null && rejected != null && accepted + rejected > 0 ? (accepted / (accepted + rejected)) * 100 : null
  const best = bestShare?.difficulty ?? mining?.best_difficulty
  const known = (value, format) => (value != null ? format(value) : null)

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {range.label}
        <span className="hidden sm:inline"> · {formatRangeWindow(range)}</span>
      </p>
      {hashrate.length === 0 && hardware.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Hashrate" data={hashrate} series={HASHRATE_SERIES} height={260} className="lg:col-span-2" expected={system?.expected_hashrate || undefined} {...chart} />
          <ChartCard title="Temperature" data={hardware} series={TEMPERATURE_SERIES} height={200} limit={temperatureLimit} {...chart} />
          <ChartCard title="Power" data={hardware} series={POWER_SERIES} height={200} {...chart} />
        </div>
      )}
      <DeviceSection
        title="Shares"
        listClassName="grid gap-x-12 md:grid-cols-2"
        rows={[
          {
            key: 'best',
            label: (
              <>
                Best share
                <MetricInfo metric="bestShare" />
              </>
            ),
            value: known(best, formatDifficulty),
          },
          { label: 'Best share this session', value: known(mining?.best_session_difficulty, formatDifficulty) },
          { label: 'Accepted shares', value: known(accepted, formatNumber) },
          { label: 'Acceptance rate', value: known(acceptance, formatPercent) },
          { label: 'Blocks found', value: known(mining?.blocks_found, formatNumber) },
        ]}
      />
    </div>
  )
}

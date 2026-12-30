import MetricChart from '@/components/charts/MetricChart'
import { formatTempTick } from '@/components/charts/chartUtils'
import { formatPower, formatTemp } from '@/lib/formatters'

const SERIES = [
  { key: 'temperature_c', name: 'Temperature', metric: 'temperature', axis: 'left', format: formatTemp, tickFormat: formatTempTick },
  { key: 'power_watts', name: 'Power', metric: 'power', axis: 'right', format: formatPower },
]

export default function HardwareHealthChart({ data, rangeHours = 24, bucketHours }) {
  return <MetricChart data={data} series={SERIES} xKey="hour" rangeHours={rangeHours} bucketHours={bucketHours} />
}

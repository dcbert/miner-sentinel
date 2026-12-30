import StatLine from '@/components/metrics/StatLine'
import MetricInfo from '@/components/metrics/MetricInfo'
import useDeviceUptime from '@/components/devices/DeviceUptime'
import { formatEfficiency, formatHashrate, formatNumber, formatPercent, formatPower, formatTemp } from '@/lib/formatters'
import { temperatureClass } from '@/lib/temperature'

/**
 * The four key numbers of one miner.
 *
 * @param {boolean} greyed the values are the last known ones, not live
 */
export default function DeviceStats({ make, deviceId, refreshKey, mining, hardware, system, temperatureLimit, greyed }) {
  const windows = useDeviceUptime(make, deviceId, refreshKey)
  const tone = greyed ? 'text-muted-foreground' : ''
  const expected = system?.expected_hashrate
  const percent = expected > 0 && mining?.hashrate_ghs != null ? (mining.hashrate_ghs / expected) * 100 : null

  const items = [
    {
      label: 'Hashrate',
      value: formatHashrate(mining?.hashrate_ghs),
      tone,
      note: (
        <>
          {percent != null ? `${formatPercent(percent)} of expected` : 'Hashrate'}
          <MetricInfo metric="hashrate" />
        </>
      ),
    },
    {
      label: 'Temperature',
      value: formatTemp(hardware?.temperature_c),
      tone: greyed ? tone : temperatureClass(hardware?.temperature_c, temperatureLimit),
      note: hardware?.fan_speed_rpm != null ? `Fan ${formatNumber(hardware.fan_speed_rpm)} rpm` : 'Temperature',
    },
    {
      label: 'Power',
      value: formatPower(hardware?.power_watts),
      tone,
      note:
        hardware?.efficiency_j_per_th > 0 ? (
          <>
            {formatEfficiency(hardware.efficiency_j_per_th)}
            <MetricInfo metric="efficiency" />
          </>
        ) : (
          'Power'
        ),
    },
    {
      label: 'Uptime, last 24 hours',
      value: formatPercent(windows?.['24h']?.uptime_percent),
      note: (
        <>
          <span className="block">Uptime 24 h</span>
          <span className="block">
            7 d {formatPercent(windows?.['7d']?.uptime_percent)} · 30 d {formatPercent(windows?.['30d']?.uptime_percent)}
          </span>
        </>
      ),
    },
  ]

  return (
    <div className="space-y-2">
      {greyed && <p className="text-sm text-muted-foreground">Last known values</p>}
      <StatLine items={items} className="sm:gap-x-14" />
    </div>
  )
}

import { eventDevicePath, failedCommand, sortBySeverity } from '@/lib/activity'
import { deviceDetailPath, getDeviceStatus } from '@/lib/devices'
import { formatPercent, formatTemp } from '@/lib/formatters'
import { temperatureTone } from '@/lib/temperature'

/** The alert message without the miner name that the row already shows. */
function withoutName(message, name) {
  const text = String(message || '')
  const rest = name && text.startsWith(`${name} `) ? text.slice(name.length + 1) : text
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

const temperatureSentence = (celsius, limit) => `${formatTemp(celsius)}, your limit is ${formatTemp(limit)}`

const OFFLINE = 'Offline, no answer from the miner'

function eventSentence(event) {
  const data = event.payload || {}
  const failed = failedCommand(event)
  if (failed) return data.error ? `${failed}: ${data.error}` : failed
  switch (event.event_type) {
    case 'device_offline':
      return OFFLINE
    case 'temperature_high':
      if (data.temperature_c != null && data.threshold_c != null) {
        return temperatureSentence(data.temperature_c, data.threshold_c)
      }
      break
    case 'expected_hashrate_drop':
      if (data.drop_percent != null) return `Hashrate ${formatPercent(data.drop_percent, 0)} below expected`
      break
    case 'fan_dead':
      return 'The fan is not spinning'
    case 'pool_down':
      return 'No new data from the pool'
  }
  return withoutName(event.message, event.device_name)
}

function collectorRow(collector) {
  if (!collector?.reachable) return null
  if (collector.status === 'unhealthy') {
    return { key: 'collector', severity: 'critical', text: 'No miner answered the last poll. Check that the miners are on.' }
  }
  if (collector.status === 'degraded') {
    const detail = collector.last_error ? `: ${collector.last_error}` : ''
    return { key: 'collector', severity: 'warn', text: `The last collector cycle had errors${detail}` }
  }
  return null
}

/**
 * One row per problem. Offline and hot miners are listed even when their alert is off,
 * so that the page never says that all is calm while the miner list shows a problem.
 */
export function attentionRows({ events, miners = [], temperatureLimit, collector }) {
  const rows = sortBySeverity(events).map((event) => ({
    key: event.id,
    severity: event.severity,
    name: event.device_name || null,
    path: event.device_name ? eventDevicePath(event) : null,
    text: eventSentence(event),
    at: event.created_at,
  }))

  const alerted = (type, miner) =>
    events.some((e) => e.event_type === type && e.device_make === miner.make && e.device_key === miner.device_id)
  const minerRow = (miner, type, text, at) => ({
    key: `${type}-${miner.id}`,
    severity: 'critical',
    name: miner.name,
    path: deviceDetailPath(miner.make, miner.device_id),
    text,
    at,
  })

  const unalerted = []
  for (const miner of miners) {
    const status = getDeviceStatus(miner)
    if (status === 'inactive') continue
    if (status === 'offline') {
      if (!alerted('device_offline', miner)) {
        unalerted.push(minerRow(miner, 'device_offline', OFFLINE, miner.last_seen_at))
      }
    } else if (
      temperatureTone(miner.temperature_c, temperatureLimit) === 'critical' &&
      !alerted('temperature_high', miner)
    ) {
      const text = temperatureSentence(miner.temperature_c, temperatureLimit)
      unalerted.push(minerRow(miner, 'temperature_high', text, miner.recorded_at))
    }
  }

  const poll = events.some((e) => e.event_type === 'collector_down') ? null : collectorRow(collector)
  const all = [...(poll ? [poll] : []), ...unalerted, ...rows]
  const rank = (row) => (row.severity === 'critical' ? 0 : 1)
  return all.sort((a, b) => rank(a) - rank(b))
}

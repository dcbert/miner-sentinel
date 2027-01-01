/**
 * Activity / alert event classification and display helpers.
 * Problems need attention; highlights are celebrations / news (not "open problems").
 */
import { deviceDetailPath } from '@/lib/devices'
import { formatDate, formatDateTime } from '@/lib/formatters'
import {
  Award,
  Fan,
  Gauge,
  Power,
  RefreshCw,
  Server,
  Target,
  Thermometer,
  TrendingDown,
  Trophy,
  Wifi,
  WifiOff,
  Wrench,
  Zap,
} from 'lucide-react'

/** Event types that are fleet issues needing attention */
export const PROBLEM_EVENT_TYPES = new Set([
  'device_offline',
  'hashrate_stagnation',
  'auto_restart',
  'temperature_high',
  'fan_dead',
  'pool_down',
  'collector_down',
  'expected_hashrate_drop',
])

/** Records, found blocks and recoveries. User actions and other info rows are only history. */
export const HIGHLIGHT_EVENT_TYPES = new Set([
  'best_difficulty',
  'device_online',
  'near_miss',
  'block_found',
])

export function isProblemEvent(ev) {
  if (!ev) return false
  if (HIGHLIGHT_EVENT_TYPES.has(ev.event_type)) return false
  if (ev.event_type?.startsWith('user_') && ev.event_type !== 'user_reboot') return false
  if (ev.severity === 'info') return false
  return PROBLEM_EVENT_TYPES.has(ev.event_type) || ev.severity === 'warn' || ev.severity === 'critical'
}

export function isHighlightEvent(ev) {
  return HIGHLIGHT_EVENT_TYPES.has(ev?.event_type)
}

const EVENT_META = {
  device_offline: {
    label: 'Device offline',
    icon: WifiOff,
    tone: 'critical',
  },
  device_online: {
    label: 'Back online',
    icon: Wifi,
    tone: 'success',
  },
  hashrate_stagnation: {
    label: 'Hashrate stagnation',
    icon: TrendingDown,
    tone: 'warn',
  },
  auto_restart: {
    label: 'Auto-restart',
    icon: Power,
    tone: 'warn',
  },
  best_difficulty: {
    label: 'New best difficulty',
    icon: Award,
    tone: 'success',
  },
  temperature_high: {
    label: 'High temperature',
    icon: Thermometer,
    tone: 'critical',
  },
  fan_dead: {
    label: 'Fan not spinning',
    icon: Fan,
    tone: 'critical',
  },
  pool_down: {
    label: 'Pool unavailable',
    icon: Server,
    tone: 'warn',
  },
  collector_down: {
    label: 'Collector unhealthy',
    icon: Server,
    tone: 'critical',
  },
  expected_hashrate_drop: {
    label: 'Below expected hashrate',
    icon: TrendingDown,
    tone: 'warn',
  },
  block_found: {
    label: 'Block found',
    icon: Trophy,
    tone: 'success',
  },
  near_miss: {
    label: 'Near miss',
    icon: Target,
    tone: 'success',
  },
  user_reboot: {
    label: 'Reboot sent',
    icon: RefreshCw,
    tone: 'neutral',
  },
  fan_changed: {
    label: 'Fan updated',
    icon: Fan,
    tone: 'neutral',
  },
  profile_changed: {
    label: 'Tuning profile updated',
    icon: Gauge,
    tone: 'neutral',
  },
}

const TONE_STYLES = {
  critical: {
    badge: 'bg-status-critical/10 text-status-critical-fg border-status-critical/30',
    strip: 'border-status-critical/30 bg-status-critical/5',
    icon: 'text-status-critical-fg',
    dot: 'bg-status-critical',
  },
  warn: {
    badge: 'bg-status-warning/10 text-status-warning-fg border-status-warning/30',
    strip: 'border-status-warning/30 bg-status-warning/5',
    icon: 'text-status-warning-fg',
    dot: 'bg-status-warning',
  },
  success: {
    badge: 'bg-status-online/10 text-status-online-fg border-status-online/30',
    strip: 'border-status-online/30 bg-status-online/5',
    icon: 'text-status-online-fg',
    dot: 'bg-status-online',
  },
  neutral: {
    badge: 'bg-muted text-muted-foreground border-border',
    strip: 'border-border bg-muted/30',
    icon: 'text-muted-foreground',
    dot: 'bg-status-stale',
  },
  info: {
    badge: 'bg-muted text-muted-foreground border-border',
    strip: 'border-border bg-muted/30',
    icon: 'text-muted-foreground',
    dot: 'bg-status-stale',
  },
}

function getEventMeta(eventType) {
  if (EVENT_META[eventType]) return EVENT_META[eventType]
  if (eventType?.startsWith('user_')) {
    return { label: eventType.replace(/^user_/, '').replace(/_/g, ' '), icon: Wrench, tone: 'neutral' }
  }
  return {
    label: (eventType || 'event').replace(/_/g, ' '),
    icon: Zap,
    tone: 'info',
  }
}

export function getToneStyles(tone) {
  return TONE_STYLES[tone] || TONE_STYLES.info
}

export function severityTone(severity, eventType) {
  if (eventType === 'block_found') return 'success'
  if (HIGHLIGHT_EVENT_TYPES.has(eventType) || eventType === 'best_difficulty') return 'success'
  if (severity === 'critical') return 'critical'
  if (severity === 'warn') return 'warn'
  if (severity === 'info') return 'info'
  return 'neutral'
}

const SEVERITY_RANK = { critical: 0, warn: 1 }

/** Critical first, then warnings, then the rest; newest first inside each group. */
export function sortBySeverity(events) {
  const rank = (ev) => SEVERITY_RANK[ev.severity] ?? 2
  const time = (ev) => new Date(ev.created_at).getTime() || 0
  return [...events].sort((a, b) => rank(a) - rank(b) || time(b) - time(a))
}

export function eventDevicePath(ev) {
  return ev.device_make && ev.device_key ? deviceDetailPath(ev.device_make, ev.device_key) : '/mining'
}

// [done, failed]; "{name}" is where the miner link goes
const CONTROL_SENTENCES = {
  reboot: () => ['Restart sent to {name}', 'Could not restart {name}'],
  fan: ({ autofanspeed, auto, fanspeed, percent }) => {
    const speed = fanspeed ?? percent
    let to = ''
    if (auto === true || autofanspeed === 1) to = ' to automatic'
    else if (speed != null) to = ` to ${speed}%`
    return [`Fan set${to} on {name}`, `Could not set the fan${to} on {name}`]
  },
  frequency: ({ frequency, mhz }) => {
    const to = frequency ?? mhz
    const text = to != null ? ` to ${to} MHz` : ''
    return [`Frequency set${text} on {name}`, `Could not set the frequency${text} on {name}`]
  },
  voltage: ({ coreVoltage, millivolts }) => {
    const to = coreVoltage ?? millivolts
    const text = to != null ? ` to ${to} mV` : ''
    return [`Core voltage set${text} on {name}`, `Could not set the core voltage${text} on {name}`]
  },
  pause: () => ['Mining paused on {name}', 'Could not pause mining on {name}'],
  resume: () => ['Mining resumed on {name}', 'Could not resume mining on {name}'],
  set_pool: () => ['Pool changed on {name}', 'Could not change the pool on {name}'],
  workmode: ({ label }) => {
    const to = label ? ` to ${label.toLowerCase()}` : ''
    return [`Work mode set${to} on {name}`, `Could not set the work mode${to} on {name}`]
  },
  profile: ({ label }) => {
    const to = label ? ` to ${label.toLowerCase()}` : ''
    return [`Tuning profile set${to} on {name}`, `Could not set the tuning profile${to} on {name}`]
  },
}

/** "Could not restart the miner" for a command that failed, otherwise null. */
export function failedCommand(ev) {
  const payload = ev.payload || {}
  const control = CONTROL_SENTENCES[payload.action]
  if (!control || payload.success !== false) return null
  return control(payload.result?.params || {})[1].replace('{name}', 'the miner')
}

/**
 * One sentence for a timeline row. The miner name is split out so that it can be a link:
 * `before + name + after`; `name` is empty for events without a miner.
 */
export function describeEvent(ev) {
  const payload = ev.payload || {}
  const name = ev.device_name || ''
  const control = CONTROL_SENTENCES[payload.action]
  let text = ev.message || getEventMeta(ev.event_type).label
  if (control) {
    const [done, failed] = control(payload.result?.params || {})
    text = (payload.success === false ? failed : done).replace('{name}', name || 'the miner')
  }
  if (payload.user && (control || /_requested$/.test(ev.event_type))) {
    text = `${text.replace(/\.$/, '')} by ${payload.user}`
  }
  if (!name) return { before: text, name: '', after: '' }
  const at = text.indexOf(name)
  if (at < 0) return { before: '', name, after: `: ${text}` }
  return { before: text.slice(0, at), name, after: text.slice(at + name.length) }
}

// The collector writes last_seen as UTC without a zone
const COLLECTOR_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/

/** Payload facts that the sentence does not say, as [label, value]. Never the pool user or password. */
export function eventDetails(ev) {
  const payload = ev.payload || {}
  const message = ev.message || ''
  const rows = []
  if (payload.error) rows.push(['Error', String(payload.error)])
  if (payload.last_seen && !/last seen/i.test(message)) {
    const seen = String(payload.last_seen)
    rows.push([
      'Last seen',
      COLLECTOR_TIME.test(seen) ? formatDateTime(`${seen.replace(' ', 'T')}Z`) : seen,
    ])
  }
  const pool = payload.result?.params?.stratumURL
  if (pool) rows.push(['New pool', String(pool)])
  if (payload.result?.restart_error) rows.push(['Restart failed', String(payload.result.restart_error)])
  return rows
}

function dayLabel(date, now) {
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return formatDate(date)
}

/** `events` newest first, as the API sends them; returns [{ label, events }]. */
export function groupByDay(events, now = new Date()) {
  const days = []
  for (const ev of events) {
    const label = dayLabel(new Date(ev.created_at), now)
    if (days.at(-1)?.label !== label) days.push({ label, events: [] })
    days.at(-1).events.push(ev)
  }
  return days
}

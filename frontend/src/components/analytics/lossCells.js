import { formatDate, formatPercent, formatTime } from '@/lib/formatters'

export const TONES = {
  good: 'bg-status-online opacity-60',
  low: 'bg-status-warning',
  bad: 'bg-status-critical',
}

// Smaller losses are normal variation
export const LOW_FROM = 5
export const SHOWN_FROM = 1

export const tone = (reached) => (reached >= 95 ? 'good' : reached >= 80 ? 'low' : 'bad')

export const barHeight = (reached) => `${Math.max(6, Math.min(100, reached))}%`

export const share = (value) =>
  formatPercent(value, (value > 0 && value < 10) || (value >= 99 && value < 99.95) ? 1 : 0)

export const cellName = (start, unit) => {
  if (unit === 'hour') return `${formatDate(start)}, ${formatTime(start)}`
  return unit === 'week' ? `Week from ${formatDate(start)}` : formatDate(start)
}

export const cellText = (cell) => {
  if (!cell) return 'no data'
  const lost = [
    cell.offline_percent >= SHOWN_FROM && `${share(cell.offline_percent)} lost offline`,
    cell.slow_percent >= SHOWN_FROM && `${share(cell.slow_percent)} lost running slow`,
  ].filter(Boolean)
  return [`${share(cell.reached_percent)} of normal`, ...lost].join(', ')
}

/** Neighbouring cells with the same main cause as one period, newest first. Hashrate always moves a little, time offline does not. */
export function lossPeriods(cells) {
  const periods = []
  cells.forEach((cell, i) => {
    const lost = cell ? cell.offline_percent + cell.slow_percent : 0
    if (!cell || (cell.offline_percent < SHOWN_FROM && lost < LOW_FROM)) return
    const cause = cell.offline_percent >= cell.slow_percent ? 'offline' : 'slow'
    const last = periods[periods.length - 1]
    if (last && last.to === i - 1 && last.cause === cause) {
      last.to = i
      last.lost.push(lost)
    } else {
      periods.push({ from: i, to: i, cause, lost: [lost] })
    }
  })
  return periods
    .map(({ lost, ...period }) => ({ ...period, percent: lost.reduce((a, b) => a + b, 0) / lost.length }))
    .reverse()
}

const shortDate = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** "Dec 30, 1:00 PM to 6:00 PM", "Dec 3 to Dec 5", "since Dec 30, 1:00 PM" */
export function periodText({ from, to }, starts, unit, end) {
  const ongoing = to === starts.length - 1
  const start = starts[from]
  if (unit === 'hour') {
    const stop = ongoing ? end : starts[to + 1]
    if (ongoing) return `Since ${shortDate(start)}, ${formatTime(start)}`
    const sameDay = shortDate(start) === shortDate(stop)
    return `${shortDate(start)}, ${formatTime(start)} to ${sameDay ? '' : `${shortDate(stop)}, `}${formatTime(stop)}`
  }
  if (unit === 'week') {
    const stop = ongoing ? end : new Date(new Date(starts[to + 1]).getTime() - 1)
    return `${shortDate(start)} to ${shortDate(stop)}`
  }
  return from === to ? shortDate(start) : `${shortDate(start)} to ${shortDate(starts[to])}`
}

/**
 * For a bucketed row (long ranges): the average, lowest and highest value under the chart's
 * own keys. A missing value stays null, so the chart shows a gap. Raw samples give {}.
 *
 * `keys` maps chart key to API key.
 */
export function bucketFields(row, keys) {
  const out = {}
  for (const [key, source] of Object.entries(keys)) {
    if (!(`${source}_min` in row)) continue
    out[key] = row[source] ?? null
    out[`${key}_min`] = row[`${source}_min`] ?? null
    out[`${key}_max`] = row[`${source}_max`] ?? null
  }
  return out
}

const PERIODS = { 1: 'hour', 4: '4 hours', 24: 'day' }

/** "hour", "4 hours" or "day"; null when points are single samples. */
export const bucketPeriod = (bucketHours) => PERIODS[bucketHours] || null

// About one point per 3 to 4 px of a typical chart width
export const MAX_POINTS = 180

const STEP_MINUTES = [5, 10, 15, 20, 30, 60, 120, 240, 360, 720, 1440]

/** The averaging step that keeps a span at or below MAX_POINTS points. */
export function averageStep(spanMs, maxPoints = MAX_POINTS) {
  const wanted = spanMs / maxPoints / 60000
  return (STEP_MINUTES.find((m) => m >= wanted) || STEP_MINUTES[STEP_MINUTES.length - 1]) * 60000
}

/** "10 minutes", "hour", "2 hours" or "day". */
export function periodLabel(ms) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 60) return `${minutes} minutes`
  if (minutes === 60) return 'hour'
  if (minutes === 1440) return 'day'
  return `${minutes / 60} hours`
}

const numbers = (rows, key) =>
  rows.map((r) => r[key]).filter((v) => v != null && Number.isFinite(Number(v))).map(Number)

function merge(group, keys, counters) {
  const out = { __x: group.reduce((sum, r) => sum + r.__x, 0) / group.length }
  for (const key of keys) {
    const values = numbers(group, key)
    if (counters.includes(key)) {
      out[key] = values.length ? values[values.length - 1] : null
      continue
    }
    out[key] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
    const low = [...values, ...numbers(group, `${key}_min`)]
    const high = [...values, ...numbers(group, `${key}_max`)]
    out[`${key}_min`] = low.length ? Math.min(...low) : null
    out[`${key}_max`] = high.length ? Math.max(...high) : null
  }
  return out
}

/**
 * Average time-sorted rows (each with `__x` in ms) into steps of `stepMs`, keeping the lowest
 * and highest value. Rows on both sides of a missing value are never put into one point, so no
 * gap disappears. `counters` are running totals: they keep the last value instead.
 */
export function averageRows(rows, keys, stepMs, counters = []) {
  const groups = []
  let last = null
  for (const row of rows) {
    const id = `${Math.floor(row.__x / stepMs)}|${keys.map((k) => (row[k] == null ? 0 : 1)).join('')}`
    if (id === last) groups[groups.length - 1].push(row)
    else groups.push([row])
    last = id
  }
  return groups.map((group) => merge(group, keys, counters))
}

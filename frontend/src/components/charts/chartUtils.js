import { formatTemp } from '@/lib/formatters'

const niceStep = (raw) => {
  const exp = Math.floor(Math.log10(raw))
  const base = 10 ** exp
  const f = raw / base
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10
  return nice * base
}

const clean = (n, step) => {
  const decimals = Math.max(0, 2 - Math.floor(Math.log10(step)))
  return Number(n.toFixed(Math.min(decimals, 10)))
}

/**
 * Round tick values covering [min, max], at most `maxTicks` of them.
 * @returns {{ ticks: number[], domain: [number, number] }}
 */
export function niceTicks(min, max, maxTicks = 5) {
  let lo = Number(min)
  let hi = Number(max)
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { ticks: [0, 1], domain: [0, 1] }
  if (lo > hi) [lo, hi] = [hi, lo]
  if (lo === hi) {
    const pad = Math.max(Math.abs(lo) * 0.05, 1)
    lo -= pad
    hi += pad
  }
  let step = niceStep((hi - lo) / (maxTicks - 1))
  let start = Math.floor(lo / step) * step
  let end = Math.ceil(hi / step) * step
  while (Math.round((end - start) / step) + 1 > maxTicks) {
    step = niceStep(step * 1.01)
    start = Math.floor(lo / step) * step
    end = Math.ceil(hi / step) * step
  }
  const ticks = []
  for (let i = 0; start + i * step <= end + step / 1e6; i += 1) ticks.push(clean(start + i * step, step))
  return { ticks, domain: [ticks[0], ticks[ticks.length - 1]] }
}

// A tight axis would make a 2% wobble look like a crash
const WIDE_METRICS = ['hashrate', 'power', 'temperature']

/** At least 10% of the value below and above the middle of the data, never below zero for positive data. */
export function padExtent(min, max, metric) {
  if (!WIDE_METRICS.includes(metric)) return [min, max]
  const mid = (min + max) / 2
  const pad = Math.abs(mid) * 0.1
  const low = Math.min(min, mid - pad)
  return [min >= 0 ? Math.max(low, 0) : low, Math.max(max, mid + pad)]
}

/** Keep a tick label on one line: Recharts wraps text at plain spaces. */
export const noWrap = (label) => String(label).replace(/ /g, '\u00a0')

/** Y axis width in px that fits the longest tick label at 12 px, plus the tick gap. */
export function axisWidth(ticks, format) {
  const longest = ticks.reduce((n, t) => Math.max(n, String(format(t)).length), 0)
  return Math.min(Math.max(longest * 7.5 + 16, 44), 140)
}

/**
 * Insert an empty row where two samples are more than `factor` sample steps apart,
 * so the line breaks instead of joining across the gap. The step is the median distance
 * unless `knownStep` (ms) is given.
 */
export function breakGaps(data, xKey = 'time', factor = 3, knownStep) {
  if (!Array.isArray(data) || data.length < (knownStep ? 2 : 3)) return data || []
  const times = data.map((d) => new Date(d[xKey]).getTime())
  const deltas = []
  for (let i = 1; i < times.length; i += 1) {
    const d = times[i] - times[i - 1]
    if (Number.isFinite(d) && d > 0) deltas.push(d)
  }
  if (deltas.length === 0) return data
  deltas.sort((a, b) => a - b)
  const step = knownStep || deltas[Math.floor(deltas.length / 2)]
  const out = [data[0]]
  for (let i = 1; i < data.length; i += 1) {
    if (times[i] - times[i - 1] > step * factor) out.push({ [xKey]: data[i - 1][xKey] })
    out.push(data[i])
  }
  return out
}

/** Whole degrees on round ticks, one decimal when the steps are fractions. */
export const formatTempTick = (v) => formatTemp(v, Number.isInteger(v) ? 0 : 1)

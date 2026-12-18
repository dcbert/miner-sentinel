/**
 * Single source of truth for metric formatting across dashboards.
 * Prefer importing from here (or @/components/dashboard which re-exports).
 */

export const MISSING = '—'

const isMissing = (value) => {
  if (value === null || value === undefined || value === '') return true
  return !Number.isFinite(Number(value))
}

// Three significant digits: 107, 17.7, 1.87
const sig3 = (n) => {
  const abs = Math.abs(n)
  if (abs >= 99.95) return Math.round(n).toString()
  if (abs >= 9.995) return n.toFixed(1)
  return n.toFixed(2)
}

export const formatNumber = (num, decimals = 0) => {
  if (isMissing(num)) return MISSING
  return Number(num).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

const HASHRATE_UNITS = ['H/s', 'kH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s']
const HASHRATE_SUFFIX = { '': 0, K: 1, M: 2, G: 3, T: 4, P: 5, E: 6 }

/**
 * Pool strings such as "103.2T" or "450M" are H/s with an SI suffix.
 * @returns {number|null} hashes per second
 */
export const parseHashrateString = (value) => {
  const m = /^\s*([\d.]+)\s*([kKMGTPE]?)(?:H\/?s)?\s*$/i.exec(String(value))
  if (!m) return null
  const n = Number(m[1])
  if (!Number.isFinite(n)) return null
  const exp = HASHRATE_SUFFIX[m[2].toUpperCase()]
  return n * 1000 ** exp
}

/**
 * @param {number|string|null|undefined} value
 * @param {string} [unit] unit of a numeric `value` (default GH/s, the API unit)
 */
export const formatHashrate = (value, unit = 'GH/s') => {
  if (isMissing(value) && typeof value !== 'string') return MISSING
  let hps
  if (typeof value === 'string' && /[A-Za-z]/.test(value)) {
    hps = parseHashrateString(value)
    if (hps === null) return MISSING
  } else {
    const index = HASHRATE_UNITS.indexOf(unit)
    if (index < 0 || isMissing(value)) return MISSING
    hps = Number(value) * 1000 ** index
  }
  if (hps < 0) return MISSING
  if (hps === 0) return `0 ${unit}`
  let i = Math.min(Math.max(Math.floor(Math.log10(hps) / 3), 0), HASHRATE_UNITS.length - 1)
  if (Number(sig3(hps / 1000 ** i)) >= 1000 && i < HASHRATE_UNITS.length - 1) i += 1
  return `${sig3(hps / 1000 ** i)} ${HASHRATE_UNITS[i]}`
}

export const formatShares = (shares) => {
  if (isMissing(shares)) return MISSING
  const n = Number(shares)
  if (n >= 1000000) {
    return `${(n / 1000000).toFixed(1)}M`
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}K`
  }
  return n.toString()
}

export const formatPower = (watts) => {
  if (isMissing(watts)) return MISSING
  const n = Number(watts)
  if (Math.abs(n) >= 999.5) return `${sig3(n / 1000)} kW`
  return `${sig3(n)} W`
}

export const formatEnergy = (kwh, decimals = 2) => {
  if (isMissing(kwh)) return MISSING
  return `${formatNumber(kwh, decimals)} kWh`
}

/** @param {number} [decimals] 0 in lists, 1 in detail views */
export const formatTemp = (celsius, decimals = 0) => {
  if (isMissing(celsius)) return MISSING
  return `${Number(celsius).toFixed(decimals)} °C`
}

const DIFFICULTY_UNITS = ['', 'K', 'M', 'G', 'T', 'P', 'E']

// Pool strings such as "888.67G" carry an SI suffix
const parseDifficulty = (diff) => {
  const m = /^\s*([\d.]+)\s*([kKMGTPE])\s*$/.exec(String(diff))
  return m ? Number(m[1]) * 1000 ** HASHRATE_SUFFIX[m[2].toUpperCase()] : Number(diff)
}

export const formatDifficulty = (diff) => {
  const n = typeof diff === 'string' ? parseDifficulty(diff) : Number(diff)
  if ((typeof diff !== 'string' && isMissing(diff)) || !Number.isFinite(n)) return MISSING
  if (n === 0) return '0'
  let i = Math.min(Math.max(Math.floor(Math.log10(Math.abs(n)) / 3), 0), DIFFICULTY_UNITS.length - 1)
  if (Number(sig3(n / 1000 ** i)) >= 1000 && i < DIFFICULTY_UNITS.length - 1) i += 1
  if (i === 0) return Math.round(n).toLocaleString('en-US')
  return `${sig3(n / 1000 ** i)} ${DIFFICULTY_UNITS[i]}`
}

export const formatPercent = (value, decimals = 1) => {
  if (isMissing(value)) return MISSING
  return `${Number(value).toFixed(decimals)}%`
}

/**
 * Odds as "1 in 7,002,398 per block" instead of a tiny percentage.
 * @param {number} probability chance in 0..1
 * @param {string} [period] suffix such as "per block" or "per day"
 */
export const formatOdds = (probability, period = '') => {
  if (isMissing(probability)) return MISSING
  const p = Number(probability)
  if (p <= 0) return MISSING
  const suffix = period ? ` ${period}` : ''
  if (p >= 1) return `Certain${suffix}`
  const n = Math.max(2, Math.round(1 / p))
  return `1 in ${n.toLocaleString('en-US')}${suffix}`
}

/**
 * @param {number} value
 * @param {string} [currency] ISO 4217 code
 * @param {{ decimals?: number, signed?: boolean, locale?: string }} [options]
 */
export const formatMoney = (value, currency = 'USD', { decimals = 2, signed = false, locale = 'en-US' } = {}) => {
  if (isMissing(value)) return MISSING
  const abs = Math.abs(Number(value))
  // Tiny non-zero amounts keep two significant digits instead of rounding to zero
  const fractionDigits = abs > 0 && abs < 0.01 ? Math.ceil(-Math.log10(abs)) + 1 : decimals
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(Number(value))
}

const SATS_THRESHOLD_BTC = 0.001

/**
 * Small BTC amounts as whole sats, larger ones in BTC.
 * @param {'auto'|'sats'|'btc'} [unit] force one unit so rows of a list stay comparable
 */
export const formatBtc = (btc, unit = 'auto') => {
  if (isMissing(btc)) return MISSING
  const n = Number(btc)
  const asSats = unit === 'sats' || (unit === 'auto' && Math.abs(n) < SATS_THRESHOLD_BTC)
  if (asSats) return `${Math.round(n * 1e8).toLocaleString('en-US')} sats`
  return `${n.toFixed(4)} BTC`
}

/** One unit for a whole list: sats when its smallest amount is below the sats threshold. */
export const pickBtcUnit = (values) => {
  const nums = values.filter((v) => !isMissing(v)).map((v) => Math.abs(Number(v)))
  return nums.length > 0 && Math.min(...nums) < SATS_THRESHOLD_BTC ? 'sats' : 'btc'
}

export const formatSatsPerKwh = (sats) => {
  if (isMissing(sats)) return MISSING
  return `${formatNumber(sats, 0)} sats/kWh`
}

/** @param {'GH/W'|'J/TH'} [unit] */
export const formatEfficiency = (value, unit = 'GH/W') => {
  if (isMissing(value)) return MISSING
  return `${sig3(Number(value))} ${unit}`
}

const toDate = (date) => {
  if (date === null || date === undefined || date === '') return null
  const d = date instanceof Date ? date : new Date(date)
  return Number.isFinite(d.getTime()) ? d : null
}

/** Full date and time, for tooltips and detail rows. */
export const formatDateTime = (date, locale) => {
  const d = toDate(date)
  if (!d) return MISSING
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' })
}

export const formatDate = (date, locale) => {
  const d = toDate(date)
  if (!d) return MISSING
  return d.toLocaleDateString(locale, { dateStyle: 'medium' })
}

export const formatTime = (date, locale) => {
  const d = toDate(date)
  if (!d) return MISSING
  return d.toLocaleTimeString(locale, { timeStyle: 'short' })
}

/** Relative below 24 h ("3h ago"), the locale date and time beyond. */
export const formatTimestamp = (date, now = new Date(), locale) => {
  const d = toDate(date)
  if (!d) return MISSING
  if (Math.abs(now.getTime() - d.getTime()) < 24 * 3600 * 1000) return formatRelativeTime(d, now)
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * Relative time for ops freshness (e.g. "45s ago", "3m ago", "2h ago").
 * @param {Date|string|number|null|undefined} date
 * @param {Date} [now]
 */
export const formatRelativeTime = (date, now = new Date()) => {
  if (date === null || date === undefined) return null
  const d = date instanceof Date ? date : new Date(date)
  if (!Number.isFinite(d.getTime())) return null

  const diffMs = Math.max(0, now.getTime() - d.getTime())
  const sec = Math.floor(diffMs / 1000)
  if (sec < 10) return 'Just now'
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hours = Math.floor(min / 60)
  if (hours < 48) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

/**
 * Freshness band for poll-based dashboards (default 2m poll).
 * @returns {'fresh'|'aging'|'stale'|'unknown'}
 */
export const getFreshnessState = (date, now = new Date(), thresholds = {}) => {
  const freshMs = thresholds.freshMs ?? 3 * 60 * 1000
  const agingMs = thresholds.agingMs ?? 15 * 60 * 1000
  if (date === null || date === undefined) return 'unknown'
  const d = date instanceof Date ? date : new Date(date)
  if (!Number.isFinite(d.getTime())) return 'unknown'
  const age = now.getTime() - d.getTime()
  if (age < freshMs) return 'fresh'
  if (age < agingMs) return 'aging'
  return 'stale'
}

// Chart axis formatters
export const formatAxisHashrate = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '0'
  if (n >= 1000000) {
    return `${(n / 1000000).toFixed(1)}P`
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}T`
  }
  return `${n.toFixed(0)}G`
}

export const formatAxisShares = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '0'
  if (n >= 1000000000) {
    return `${(n / 1000000000).toFixed(1)}B`
  }
  if (n >= 1000000) {
    return `${(n / 1000000).toFixed(1)}M`
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}K`
  }
  return n.toString()
}

export const formatAxisDifficulty = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '0'
  if (n >= 1000000000) {
    return `${(n / 1000000000).toFixed(1)}B`
  }
  if (n >= 1000000) {
    return `${(n / 1000000).toFixed(1)}M`
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}K`
  }
  return n.toString()
}

export const formatAxisPower = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '0'
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}kW`
  }
  return `${n.toFixed(0)}W`
}

// Re-export adaptive time-axis helpers
export {
  chartTimeAxisFromRange,
  getChartTimeAxisConfig,
  parseChartTime,
} from '@/lib/timeRange'

import { formatDate, formatNumber, formatPercent, formatRelativeTime } from '@/lib/formatters'
import { BLOCKS_PER_DAY } from './assumptions'

const HASHES_PER_DIFFICULTY = 4294967296

const SCALES = [
  [1e18, 'quintillion'],
  [1e15, 'quadrillion'],
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
]

/** 385,582,212,000,000,000 reads as "386 quadrillion". */
export function formatWords(value) {
  const n = Number(value.toPrecision(3))
  const scale = SCALES.find(([size]) => n >= size)
  if (scale) return `${Number((n / scale[0]).toPrecision(3)).toLocaleString('en-US')} ${scale[1]}`
  return formatNumber(n, n < 10 && !Number.isInteger(n) ? 1 : 0)
}

const unit = (amount, name) => {
  const rounded = amount >= 10 ? Math.round(amount) : Number(amount.toFixed(1))
  return `about ${formatWords(rounded)} ${name}${rounded === 1 ? '' : 's'}`
}

/** For use inside a sentence or under a label: "5m ago" or "just now" below 24 hours, else the date. */
export function formatWhen(date) {
  const age = Date.now() - new Date(date).getTime()
  return age < 24 * 3600 * 1000 ? formatRelativeTime(date).replace('Just', 'just') : formatDate(date)
}

export function formatWait(seconds) {
  if (seconds < 60) return 'less than a minute'
  if (seconds < 3600) return unit(seconds / 60, 'minute')
  if (seconds < 48 * 3600) return unit(seconds / 3600, 'hour')
  const days = seconds / 86400
  if (days < 60) return unit(days, 'day')
  if (days < 730) return unit(days / 30.44, 'month')
  return unit(days / 365, 'year')
}

/** Chance of at least one hit in `tries`; log1p and expm1 keep tiny chances exact. */
const chance = (perTry, tries) => -Math.expm1(tries * Math.log1p(-perTry))

const percent = (p) => (p > 0.99 ? 'over 99%' : formatPercent(p * 100, p < 0.1 ? 1 : 0))

/** A chance as "1 in N", or as a percentage where "1 in 1" would say nothing. */
const oneIn = (p) => `1 in ${formatWords(1 / p)}`

export function periodOdds(perBlock, blocks) {
  const expected = perBlock * blocks
  if (blocks > 1 && expected >= 1) return `About ${formatWords(expected)} ${expected < 1.05 ? 'block' : 'blocks'} expected`
  const p = chance(perBlock, blocks)
  if (p >= 0.5) return `${percent(p)} chance`
  return `1 in ${formatNumber(Math.max(2, Math.round(1 / p)))}`
}

export function yearSentence(perBlock) {
  const blocks = BLOCKS_PER_DAY * 365
  const expected = perBlock * blocks
  if (expected >= 1) return `About ${formatWords(expected)} ${expected < 1.05 ? 'block' : 'blocks'} expected this year`
  const p = chance(perBlock, blocks)
  if (p >= 0.5) return `About a ${percent(p)} chance to find a block this year`
  return `About ${oneIn(p)} to find a block this year`
}

export const secondsToBeat = (difficulty, hashrateGhs) => (difficulty * HASHES_PER_DIFFICULTY) / (hashrateGhs * 1e9)

export function beatChance(windowSeconds, expectedSeconds) {
  const p = -Math.expm1(-windowSeconds / expectedSeconds)
  return p >= 0.01 ? percent(p) : oneIn(p)
}

import { describe, expect, it } from 'vitest'
import { axisWidth, noWrap, breakGaps, formatTempTick, niceTicks } from '../chartUtils'

describe('niceTicks', () => {
  it('returns round ticks that cover the data, at most 5', () => {
    const { ticks, domain } = niceTicks(33.2, 71.9)
    expect(ticks.length).toBeLessThanOrEqual(5)
    ticks.forEach((t) => expect(t % 10).toBe(0))
    expect(domain[0]).toBeLessThanOrEqual(33.2)
    expect(domain[1]).toBeGreaterThanOrEqual(71.9)
  })

  it('keeps large raw values round', () => {
    const { ticks } = niceTicks(1_234_567, 1_987_654)
    expect(ticks.length).toBeLessThanOrEqual(5)
    ticks.forEach((t) => expect(Number.isInteger(t)).toBe(true))
  })

  it('has no float noise on small steps', () => {
    const { ticks } = niceTicks(0.1, 0.7)
    expect(ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8].slice(0, ticks.length))
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(0.7)
  })

  it('handles a flat series and bad input', () => {
    const flat = niceTicks(50, 50)
    expect(flat.domain[0]).toBeLessThan(50)
    expect(flat.domain[1]).toBeGreaterThan(50)
    expect(niceTicks(NaN, 3).ticks).toEqual([0, 1])
  })
})

describe('formatTempTick', () => {
  it('shows decimals only for fractional ticks', () => {
    expect(formatTempTick(60)).toBe('60 °C')
    expect(formatTempTick(32.5)).toBe('32.5 °C')
  })
})

describe('noWrap', () => {
  it('replaces plain spaces so a label stays on one line', () => {
    expect(noWrap('550 GH/s')).toBe('550\u00a0GH/s')
  })
})

describe('axisWidth', () => {
  it('grows with the longest label', () => {
    const short = axisWidth([0, 10], (v) => `${v} W`)
    const long = axisWidth([0, 1000000], (v) => `${v} GH/s`)
    expect(long).toBeGreaterThan(short)
  })
})

describe('breakGaps', () => {
  const at = (min) => new Date(Date.UTC(2025, 0, 1, 0, min)).toISOString()
  const row = (min, v) => ({ time: at(min), v })

  it('leaves regular data alone', () => {
    const data = [row(0, 1), row(5, 2), row(10, 3), row(15, 4)]
    expect(breakGaps(data, 'time')).toEqual(data)
  })

  it('inserts an empty row where samples are more than 3 steps apart', () => {
    const data = [row(0, 1), row(5, 2), row(10, 3), row(60, 4), row(65, 5)]
    const out = breakGaps(data, 'time')
    expect(out).toHaveLength(6)
    expect(out[3]).toEqual({ time: at(10) })
    expect(out[3].v).toBeUndefined()
  })

  it('does not break at exactly 3 steps', () => {
    const data = [row(0, 1), row(5, 2), row(10, 3), row(25, 4)]
    expect(breakGaps(data, 'time')).toHaveLength(4)
  })

  it('handles short and empty input', () => {
    expect(breakGaps([], 'time')).toEqual([])
    expect(breakGaps(undefined, 'time')).toEqual([])
    expect(breakGaps([row(0, 1), row(100, 2)], 'time')).toHaveLength(2)
  })
})

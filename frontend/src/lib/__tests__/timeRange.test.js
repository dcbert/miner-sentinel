import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_TIME_RANGE_KEY,
  MAX_TIME_RANGE_DAYS,
  TIME_RANGE_STORAGE_KEY,
  chartTimeAxisFromRange,
  durationParts,
  formatRangeWindow,
  fromDatetimeLocalValue,
  getChartTimeAxisConfig,
  getPreset,
  getTimeTicks,
  isTimeRangeRoute,
  isWholeDay,
  loadStoredTimeRange,
  parseChartTime,
  resolveTimeRange,
  saveStoredTimeRange,
  toAnalyticsParams,
  toDatetimeLocalValue,
  toDaysParams,
  toHoursParams,
  toTimeRangeParams,
} from '@/lib/timeRange'

describe('timeRange helpers', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('defaults to 24h ending at now', () => {
    const now = new Date('2026-07-23T12:00:00.000Z')
    const range = resolveTimeRange(null, now)
    expect(range.key).toBe('24h')
    expect(range.key).toBe(DEFAULT_TIME_RANGE_KEY)
    expect(range.mode).toBe('preset')
    expect(range.hours).toBe(24)
    expect(range.days).toBe(1)
    expect(range.to.getTime()).toBe(now.getTime())
    expect(range.from.getTime()).toBe(now.getTime() - 24 * 60 * 60 * 1000)
    expect(range.label).toMatch(/24 hours/i)
  })

  it('resolves 7d preset', () => {
    const now = new Date('2026-07-23T12:00:00.000Z')
    const range = resolveTimeRange({ mode: 'preset', key: '7d' }, now)
    expect(range.hours).toBe(168)
    expect(range.days).toBe(7)
    expect(range.label).toMatch(/7 days/i)
  })

  it('resolves 1h without inflating days for display duration', () => {
    const now = new Date('2026-07-23T12:00:00.000Z')
    const range = resolveTimeRange({ mode: 'preset', key: '1h' }, now)
    expect(range.hours).toBe(1)
    // days is ceil(hours/24) minimum 1 — API uses hours as the single window
    expect(range.days).toBe(1)
  })

  it('resolves custom absolute range', () => {
    const from = '2026-07-01T00:00:00.000Z'
    const to = '2026-07-10T00:00:00.000Z'
    const range = resolveTimeRange({ mode: 'custom', from, to })
    expect(range.mode).toBe('custom')
    expect(range.key).toBe('custom')
    expect(range.days).toBe(9)
    expect(range.label).toContain('–')
  })

  it('falls back when custom range is invalid', () => {
    const range = resolveTimeRange({ mode: 'custom', from: 'bad', to: 'also-bad' })
    expect(range.mode).toBe('preset')
    expect(range.key).toBe(DEFAULT_TIME_RANGE_KEY)
  })

  it('maps analytics/hours/days params with absolute from/to', () => {
    const now = new Date('2026-07-23T12:00:00.000Z')
    const range = resolveTimeRange({ mode: 'preset', key: '30d' }, now)
    const params = toAnalyticsParams(range)
    expect(params.hours).toBe(range.hours)
    expect(params.days).toBe(range.days)
    expect(params.from).toBe(range.from.toISOString())
    expect(params.to).toBe(range.to.toISOString())
    expect(toHoursParams(range)).toEqual(params)
    expect(toDaysParams(range)).toEqual(params)
    expect(toTimeRangeParams(range)).toEqual(params)
  })

  it('includes absolute bounds for custom ranges', () => {
    const from = '2026-06-01T00:00:00.000Z'
    const to = '2026-06-08T00:00:00.000Z'
    const range = resolveTimeRange({ mode: 'custom', from, to })
    const params = toTimeRangeParams(range)
    expect(params.from).toBe(new Date(from).toISOString())
    expect(params.to).toBe(new Date(to).toISOString())
    expect(params.hours).toBe(range.hours)
    expect(params.days).toBe(range.days)
  })

  it('durationParts enforces minimums', () => {
    const a = new Date('2026-01-01T00:00:00Z')
    const b = new Date('2026-01-01T00:30:00Z')
    expect(durationParts(a, b)).toEqual({ hours: 1, days: 1 })
  })

  it('round-trips datetime-local values', () => {
    const d = new Date(2026, 6, 23, 15, 30, 0)
    const local = toDatetimeLocalValue(d)
    expect(local).toMatch(/^2026-07-23T15:30$/)
    const parsed = fromDatetimeLocalValue(local)
    expect(parsed.getFullYear()).toBe(2026)
    expect(parsed.getMonth()).toBe(6)
    expect(parsed.getDate()).toBe(23)
  })

  it('persists and loads stored range', () => {
    saveStoredTimeRange({ mode: 'preset', key: '7d' })
    expect(JSON.parse(localStorage.getItem(TIME_RANGE_STORAGE_KEY)).key).toBe('7d')
    expect(loadStoredTimeRange()).toEqual({ mode: 'preset', key: '7d' })

    saveStoredTimeRange({
      mode: 'custom',
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-02T00:00:00.000Z',
    })
    expect(loadStoredTimeRange().mode).toBe('custom')
  })

  it('isTimeRangeRoute hides settings and login', () => {
    expect(isTimeRangeRoute('/')).toBe(true)
    expect(isTimeRangeRoute('/mining')).toBe(true)
    expect(isTimeRangeRoute('/analytics')).toBe(true)
    expect(isTimeRangeRoute('/devices/bitaxe/x')).toBe(true)
    expect(isTimeRangeRoute('/settings')).toBe(false)
    expect(isTimeRangeRoute('/login')).toBe(false)
  })

  it('parseChartTime accepts ISO and unix seconds', () => {
    const iso = parseChartTime('2026-07-23T12:00:00.000Z')
    expect(iso).toBeInstanceOf(Date)
    expect(iso.toISOString()).toBe('2026-07-23T12:00:00.000Z')
    const sec = parseChartTime(1700000000)
    expect(sec.getTime()).toBe(1700000000 * 1000)
  })

  it('getChartTimeAxisConfig adapts labels by window length', () => {
    const ts = '2026-07-23T15:30:00.000Z'
    const short = getChartTimeAxisConfig(1)
    expect(short.bucket).toBe('minutes')
    // 1h ticks emphasize time-of-day
    expect(short.tick(ts)).toMatch(/\d/)

    const day = getChartTimeAxisConfig(24)
    expect(day.bucket).toBe('hours')

    const week = getChartTimeAxisConfig(24 * 7)
    expect(week.bucket).toBe('days')
    // multi-day ticks should include a month/day style label (locale-dependent)
    expect(week.tick(ts).length).toBeGreaterThan(0)

    const month = getChartTimeAxisConfig(24 * 30)
    expect(month.bucket).toBe('weeks')
    // tooltip always richer than tick for long ranges
    expect(month.tooltip(ts).length).toBeGreaterThanOrEqual(month.tick(ts).length)
  })

  it('chartTimeAxisFromRange uses range.hours', () => {
    const cfg = chartTimeAxisFromRange({ hours: 6 })
    expect(cfg.bucket).toBe('minutes')
    expect(chartTimeAxisFromRange(null).bucket).toBe('hours') // default 24h
  })

  it('getTimeTicks gives round local times and respects the maximum', () => {
    const from = new Date(2026, 11, 29, 16, 47).getTime()
    const ticks = getTimeTicks(from, from + 24 * 3600000, 4)
    expect(ticks.length).toBeLessThanOrEqual(4)
    ticks.forEach((t) => expect([new Date(t).getMinutes(), new Date(t).getHours() % 12]).toEqual([0, 0]))

    const days = getTimeTicks(from, from + 90 * 24 * 3600000, 4)
    expect(days.length).toBeLessThanOrEqual(4)
    days.forEach((t) => expect(new Date(t).getHours()).toBe(0))
    expect(getTimeTicks(from, from, 4)).toEqual([])
  })

  it('shows clock times up to 48 h and dates above', () => {
    const at = new Date(2026, 11, 27, 16, 0)
    expect(getChartTimeAxisConfig(24).tick(at)).toBe(at.toLocaleString(undefined, { hour: 'numeric', minute: '2-digit' }))
    expect(getChartTimeAxisConfig(24 * 7).tick(at)).toBe(at.toLocaleString(undefined, { month: 'short', day: 'numeric' }))
  })

  it('knows a value that stands for a whole day', () => {
    expect(['2026-12-27', '2026-12-27T00:00:00+00:00', '2026-12-27T04:00:00+00:00'].map(isWholeDay))
      .toEqual([true, true, false])
  })

  it('reads a bare date as local midnight', () => {
    const d = parseChartTime('2026-12-27')
    expect([d.getDate(), d.getHours()]).toEqual([27, 0])
  })

  it('getPreset falls back to default', () => {
    expect(getPreset('nope').key).toBe(DEFAULT_TIME_RANGE_KEY)
  })

  it('caps custom range constant matches backend', () => {
    expect(MAX_TIME_RANGE_DAYS).toBe(90)
  })

  it('formatRangeWindow includes arrow', () => {
    const range = resolveTimeRange({ mode: 'preset', key: '1h' }, new Date('2026-07-23T12:00:00Z'))
    expect(formatRangeWindow(range)).toContain('→')
  })
})

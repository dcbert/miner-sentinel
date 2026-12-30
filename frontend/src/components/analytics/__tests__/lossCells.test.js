import { describe, expect, it } from 'vitest'
import { lossPeriods, periodText } from '../lossCells'

const cell = (offline, slow = 0) => ({ reached_percent: 100 - offline - slow, offline_percent: offline, slow_percent: slow })
const days = Array.from({ length: 6 }, (_, i) => new Date(2026, 2, i + 1).toISOString())
const hours = Array.from({ length: 6 }, (_, i) => new Date(2026, 2, 1, i + 10).toISOString())

describe('lossPeriods', () => {
  it('joins neighbours with the same cause and leaves out normal and unknown time', () => {
    expect(lossPeriods([cell(0, 4), cell(20), cell(40), cell(0, 10), null, cell(0, 10)])).toEqual([
      { from: 5, to: 5, cause: 'slow', percent: 10 },
      { from: 3, to: 3, cause: 'slow', percent: 10 },
      { from: 1, to: 2, cause: 'offline', percent: 30 },
    ])
  })
})

describe('periodText', () => {
  it('names days and hours', () => {
    expect(periodText({ from: 1, to: 1 }, days, 'day', days[5])).toBe('Mar 2')
    expect(periodText({ from: 1, to: 2 }, days, 'day', days[5])).toBe('Mar 2 to Mar 3')
    expect(periodText({ from: 0, to: 1 }, hours, 'hour', hours[5])).toMatch(/^Mar 1, 10:00.AM to 12:00.PM$/)
    expect(periodText({ from: 4, to: 5 }, hours, 'hour', hours[5])).toMatch(/^Since Mar 1, 2:00.PM$/)
  })
})

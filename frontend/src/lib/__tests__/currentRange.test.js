import { resolveTimeRange } from '@/lib/timeRange'
import { describe, expect, it } from 'vitest'
import { currentRange } from '../currentRange'

describe('currentRange', () => {
  it('moves a preset window to now and keeps a custom one', () => {
    const old = resolveTimeRange({ mode: 'preset', key: '24h' }, new Date('2026-01-02T00:00:00Z'))
    expect(currentRange(old).to.getTime()).toBeGreaterThan(old.to.getTime())
    expect(currentRange(old).hours).toBe(24)

    const custom = resolveTimeRange({ mode: 'custom', from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' })
    expect(currentRange(custom)).toBe(custom)
  })
})

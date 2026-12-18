import { describe, expect, it } from 'vitest'
import { eventDevicePath, sortBySeverity } from '@/lib/activity'

const ev = (id, severity, created_at) => ({ id, severity, created_at })

describe('sortBySeverity', () => {
  it('puts critical before warnings, then newest first', () => {
    const sorted = sortBySeverity([
      ev(1, 'warn', '2026-01-03T10:00:00Z'),
      ev(2, 'critical', '2026-01-01T10:00:00Z'),
      ev(3, 'warn', '2026-01-04T10:00:00Z'),
      ev(4, 'critical', '2026-01-02T10:00:00Z'),
      ev(5, 'info', '2026-01-05T10:00:00Z'),
    ])
    expect(sorted.map((e) => e.id)).toEqual([4, 2, 3, 1, 5])
  })

  it('does not change the input array', () => {
    const input = [ev(1, 'warn', '2026-01-01T00:00:00Z'), ev(2, 'critical', '2026-01-01T00:00:00Z')]
    sortBySeverity(input)
    expect(input.map((e) => e.id)).toEqual([1, 2])
  })
})

describe('eventDevicePath', () => {
  it('links to the device page', () => {
    expect(eventDevicePath({ device_make: 'bitaxe', device_key: 'abc' })).toBe('/devices/bitaxe/abc')
  })

  it('falls back to the devices list', () => {
    expect(eventDevicePath({})).toBe('/mining')
  })
})

import { describe, expect, it } from 'vitest'
import {
  clearFieldErrors,
  deviceDetailPath,
  deviceStatusLabel,
  formatDuration,
  getDeviceAvailability,
  getDeviceStatus,
  isDeviceOnline,
  legacyDevicePath,
  isValidHost,
  makeLabel,
  mapDeviceApiErrors,
  ONLINE_MAX_AGE_MS,
  slugifyDeviceId,
  unwrapList,
  validateDeviceForm,
} from '@/lib/devices'

const freshIso = () => new Date().toISOString()
const staleIso = () => new Date(Date.now() - ONLINE_MAX_AGE_MS - 60_000).toISOString()
const ancientIso = () => new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()

describe('getDeviceStatus / isDeviceOnline', () => {
  it('returns unknown/false for null', () => {
    expect(getDeviceStatus(null)).toBe('unknown')
    expect(isDeviceOnline(null)).toBe(false)
  })

  it('returns inactive when deactivated', () => {
    expect(
      getDeviceStatus({
        is_active: false,
        last_seen_at: freshIso(),
        error_message: null,
      }),
    ).toBe('inactive')
    expect(isDeviceOnline({ is_active: false, last_seen_at: freshIso() })).toBe(false)
  })

  it('returns offline when never seen or error', () => {
    expect(
      getDeviceStatus({ is_active: true, last_seen_at: null, error_message: null }),
    ).toBe('offline')
    expect(
      getDeviceStatus({
        is_active: true,
        last_seen_at: freshIso(),
        error_message: 'connection refused',
      }),
    ).toBe('offline')
  })

  it('returns online when active, freshly seen, no error', () => {
    expect(
      getDeviceStatus({
        is_active: true,
        last_seen_at: freshIso(),
        error_message: null,
      }),
    ).toBe('online')
    expect(
      isDeviceOnline({
        is_active: true,
        last_seen_at: freshIso(),
        error_message: null,
      }),
    ).toBe(true)
  })

  it('returns stale when last_seen aged but within hour', () => {
    expect(
      getDeviceStatus({
        is_active: true,
        last_seen_at: staleIso(),
        error_message: null,
      }),
    ).toBe('stale')
    expect(isDeviceOnline({ is_active: true, last_seen_at: staleIso() })).toBe(false)
  })

  it('returns offline when last_seen is very old', () => {
    expect(
      getDeviceStatus({
        is_active: true,
        last_seen_at: ancientIso(),
        error_message: null,
      }),
    ).toBe('offline')
  })

  it('labels map correctly', () => {
    expect(deviceStatusLabel('online')).toBe('Online')
    expect(deviceStatusLabel('inactive')).toBe('Disabled')
    expect(deviceStatusLabel('stale')).toBe('Stale')
  })
})

describe('unwrapList / paths / labels', () => {
  it('unwraps paginated and bare lists', () => {
    expect(unwrapList(null)).toEqual([])
    expect(unwrapList([1])).toEqual([1])
    expect(unwrapList({ results: [1, 2] })).toEqual([1, 2])
  })

  it('builds paths and labels', () => {
    expect(deviceDetailPath('bitaxe', 'x')).toBe('/devices/bitaxe/x')
    expect(legacyDevicePath('avalon', 'a')).toBe('/avalon/device/a')
    expect(makeLabel('bitaxe')).toBe('Bitaxe')
    expect(makeLabel('custom')).toBe('Custom')
  })
})

describe('slugifyDeviceId', () => {
  it('derives a lowercase hyphenated id', () => {
    expect(slugifyDeviceId('Living Room Miner')).toBe('living-room-miner')
    expect(slugifyDeviceId('  Café #2 / Attic ')).toBe('cafe-2-attic')
    expect(slugifyDeviceId('')).toBe('')
  })
})

describe('validateDeviceForm', () => {
  it('flags empty required fields', () => {
    expect(validateDeviceForm({ device_id: '', device_name: ' ', ip_address: '' })).toEqual({
      device_name: expect.any(String),
      device_id: expect.any(String),
      ip_address: expect.any(String),
    })
  })

  it('checks the host format', () => {
    const base = { device_id: 'a', device_name: 'A' }
    expect(validateDeviceForm({ ...base, ip_address: '192.168.1.100' })).toEqual({})
    expect(validateDeviceForm({ ...base, ip_address: 'miner.local' })).toEqual({})
    expect(validateDeviceForm({ ...base, ip_address: '192.168.1.300' }).ip_address).toBeTruthy()
    expect(validateDeviceForm({ ...base, ip_address: '192.168.1' }).ip_address).toBeTruthy()
    expect(isValidHost('not a host')).toBe(false)
  })
})

describe('mapDeviceApiErrors', () => {
  it('maps field errors and names blank fields', () => {
    expect(
      mapDeviceApiErrors({
        device_id: ['This field may not be blank.'],
        ip_address: ['Enter a valid IPv4 or IPv6 address.', 'Other.'],
        unknown: ['x'],
      }),
    ).toEqual({
      device_id: 'This field is required.',
      ip_address: 'Enter a valid IPv4 or IPv6 address. Other.',
    })
  })

  it('returns nothing for non-field bodies', () => {
    expect(mapDeviceApiErrors({ detail: 'nope' })).toEqual({})
    expect(mapDeviceApiErrors(null)).toEqual({})
  })
})

describe('clearFieldErrors', () => {
  it('removes only the given fields', () => {
    const errors = { device_name: 'a', device_id: 'b', ip_address: 'c' }
    expect(clearFieldErrors(errors, ['device_name', 'device_id'])).toEqual({ ip_address: 'c' })
    expect(errors.device_name).toBe('a')
  })

  it('returns the same object when nothing changes', () => {
    const errors = { ip_address: 'c' }
    expect(clearFieldErrors(errors, ['device_name'])).toBe(errors)
  })
})

describe('formatDuration', () => {
  it('uses minutes, hours and days', () => {
    expect(formatDuration(5_000)).toBe('1m')
    expect(formatDuration(5 * 60_000)).toBe('5m')
    expect(formatDuration(3 * 3600_000 + 60_000)).toBe('3h')
    expect(formatDuration(50 * 3600_000)).toBe('2d')
  })
})

describe('getDeviceAvailability', () => {
  const now = new Date('2026-01-10T12:00:00Z')
  const hoursAgo = (h) => new Date(now.getTime() - h * 3600_000).toISOString()

  it('reports duration, since and reason for an offline device', () => {
    const a = getDeviceAvailability(
      { is_active: true, last_seen_at: hoursAgo(3), error_message: ' connection refused ' },
      now,
    )
    expect(a.isOffline).toBe(true)
    expect(a.isDisabled).toBe(false)
    expect(a.duration).toBe('3h')
    expect(a.label).toBe('Offline 3h')
    expect(a.since.toISOString()).toBe(hoursAgo(3))
    expect(a.reason).toBe('connection refused')
  })

  it('has no duration when the device was never seen', () => {
    const a = getDeviceAvailability({ is_active: true, last_seen_at: null, error_message: null }, now)
    expect(a.isOffline).toBe(true)
    expect(a.label).toBe('Offline')
    expect(a.since).toBeNull()
    expect(a.reason).toBeNull()
  })

  it('never treats a disabled device as offline', () => {
    const a = getDeviceAvailability(
      { is_active: false, last_seen_at: hoursAgo(5), error_message: 'timeout' },
      now,
    )
    expect(a.isDisabled).toBe(true)
    expect(a.isOffline).toBe(false)
    expect(a.label).toBeNull()
    expect(a.reason).toBeNull()
  })

  it('is neither offline nor disabled when online or missing', () => {
    const online = getDeviceAvailability({ is_active: true, last_seen_at: now.toISOString() }, now)
    expect(online.isOffline).toBe(false)
    expect(online.isDisabled).toBe(false)
    expect(getDeviceAvailability(null, now).isOffline).toBe(false)
  })
})

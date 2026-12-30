import api from '@/lib/api'
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import useDocumentTitle, { buildTitle } from '../useDocumentTitle'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))

function mockFleet(devices, openCount = 0) {
  api.get.mockImplementation((url) =>
    Promise.resolve({ data: url === '/api/devices/' ? { results: devices } : { open_count: openCount } }),
  )
}

const online = { make: 'bitaxe', device_id: 'a', device_name: 'Garage', is_active: true, last_seen_at: new Date().toISOString() }
const offline = { ...online, device_id: 'b', device_name: 'Attic', error_message: 'timeout' }
const disabled = { ...offline, device_id: 'c', is_active: false }

describe('buildTitle', () => {
  it('puts offline miners before alerts', () => {
    expect(buildTitle({ page: 'Overview', offlineCount: 1, alertCount: 3 })).toBe('1 offline · Overview · MinerSentinel')
    expect(buildTitle({ page: 'Mining', alertCount: 1 })).toBe('1 alert · Mining · MinerSentinel')
    expect(buildTitle({ page: 'Settings' })).toBe('Settings · MinerSentinel')
  })
})

describe('useDocumentTitle', () => {
  it('counts offline miners but not disabled ones', async () => {
    mockFleet([online, offline, disabled])
    renderHook(() => useDocumentTitle('/', 'Overview'))
    await waitFor(() => expect(document.title).toBe('1 offline · Overview · MinerSentinel'))
  })

  it('uses the miner name on a device page and resets on unmount', async () => {
    mockFleet([online])
    const { unmount } = renderHook(() => useDocumentTitle('/devices/bitaxe/a', 'Device'))
    await waitFor(() => expect(document.title).toBe('Garage · MinerSentinel'))
    unmount()
    expect(document.title).toBe('MinerSentinel')
  })
})

describe('device page titles with special characters', () => {
  it.each(['rig%1', 'rig 1/x', '50%'])('finds the miner %s', async (id) => {
    mockFleet([{ ...online, device_id: id }])
    renderHook(() => useDocumentTitle(`/devices/bitaxe/${encodeURIComponent(id)}`, 'Device'))
    await waitFor(() => expect(document.title).toBe('Garage · MinerSentinel'))
  })

  it('does not crash on a malformed address', async () => {
    mockFleet([{ ...online, device_id: 'rig%1' }])
    renderHook(() => useDocumentTitle('/devices/bitaxe/rig%1', 'Device'))
    await waitFor(() => expect(document.title).toBe('Garage · MinerSentinel'))
  })
})

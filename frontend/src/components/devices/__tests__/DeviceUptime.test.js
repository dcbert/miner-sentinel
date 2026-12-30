import api from '@/lib/api'
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import useDeviceUptime from '../DeviceUptime'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))

describe('useDeviceUptime', () => {
  it('returns the windows of the miner', async () => {
    const windows = { '24h': { uptime_percent: 100 } }
    api.get.mockResolvedValue({ data: { devices: [{ windows }] } })
    const { result } = renderHook(() => useDeviceUptime('bitaxe', 'a'))

    await waitFor(() => expect(result.current).toEqual(windows))
    expect(api.get).toHaveBeenCalledWith('/api/uptime/', { params: { make: 'bitaxe', device_id: 'a' } })
  })

  it('stays unknown when the request fails', async () => {
    api.get.mockRejectedValue(new Error('down'))
    const { result } = renderHook(() => useDeviceUptime('bitaxe', 'a'))

    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(result.current).toBeNull()
  })
})

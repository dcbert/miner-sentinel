import { describe, expect, it } from 'vitest'

import { describeFirmware, firmwareKey, hasFirmwareUpdate, indexFirmware } from '../firmware'

describe('firmware helpers', () => {
  it('indexes entries by make and device id', () => {
    const map = indexFirmware({ devices: [{ make: 'bitaxe', device_id: 'a', state: 'up_to_date' }] })
    expect(map[firmwareKey('bitaxe', 'a')].state).toBe('up_to_date')
    expect(indexFirmware({})).toEqual({})
    expect(indexFirmware(null)).toEqual({})
  })

  it('describes an up to date device', () => {
    const info = describeFirmware({ state: 'up_to_date', installed_version: 'v2.15.4' })
    expect(info).toMatchObject({ installed: 'v2.15.4', status: 'Up to date', tone: 'ok' })
  })

  it('describes an available update with the release date', () => {
    const entry = {
      state: 'update_available',
      installed_version: 'v2.15.4',
      latest_version: 'v2.15.5',
      published_at: '2026-12-10T08:30:00Z',
    }
    const info = describeFirmware(entry)
    expect(info.status).toBe('v2.15.5 available')
    expect(info.tone).toBe('warning')
    expect(info.detail).toMatch(/^Released /)
    expect(hasFirmwareUpdate(entry)).toBe(true)
  })

  it('shows no update feed for Avalon', () => {
    const info = describeFirmware({ state: 'no_feed', installed_version: '25021401_56abae7' })
    expect(info).toMatchObject({ installed: '25021401_56abae7', status: 'No update feed' })
  })

  it('shows Could not check with the last check time', () => {
    const info = describeFirmware({ state: 'check_failed', installed_version: 'v1', checked_at: '2026-12-18T10:00:00Z' })
    expect(info.status).toBe('Could not check')
    expect(info.detail).toMatch(/^Last check /)
  })

  it('uses the missing marker without an installed version', () => {
    expect(describeFirmware({ state: 'pending' }).installed).toBe('—')
    expect(describeFirmware(null)).toBeNull()
  })
})

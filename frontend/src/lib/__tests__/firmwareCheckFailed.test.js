import { describe, expect, it } from 'vitest'
import { describeFirmware } from '../firmware'

describe('describeFirmware after a failed check', () => {
  it('says the check failed even when an update is already known', () => {
    const { status, detail } = describeFirmware({
      state: 'update_available',
      installed_version: 'v1.0.0',
      latest_version: 'v1.1.0',
      published_at: '2026-01-02T00:00:00Z',
      checked_at: '2026-01-03T00:00:00Z',
      check_failed: true,
    })
    expect(status).toBe('v1.1.0 available')
    expect(detail).toMatch(/Released .*Could not check.*Last check /)
  })
})

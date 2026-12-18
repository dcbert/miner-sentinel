import { describe, expect, it } from 'vitest'
import { getFleetState } from '../FleetStatusStrip'

const base = { enabledCount: 3, offlineCount: 0, openCount: 0, criticalCount: 0 }

describe('getFleetState', () => {
  it('is online when nothing is wrong', () => {
    expect(getFleetState(base)).toBe('online')
  })

  it('is critical when an enabled device is offline', () => {
    expect(getFleetState({ ...base, offlineCount: 1 })).toBe('critical')
  })

  it('is warning for open non-critical alerts only', () => {
    expect(getFleetState({ ...base, openCount: 2 })).toBe('warning')
    expect(getFleetState({ ...base, openCount: 2, criticalCount: 1 })).toBe('critical')
  })

  it('is unknown when no device is enabled', () => {
    expect(getFleetState({ ...base, enabledCount: 0 })).toBe('unknown')
  })
})

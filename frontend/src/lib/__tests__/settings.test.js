import { describe, expect, it } from 'vitest'
import {
  activeChannelNames,
  isTabDirty,
  minutesToPolls,
  pollsToMinutes,
  resolveSettingsTab,
} from '../settings'

describe('resolveSettingsTab', () => {
  it('keeps known tabs', () => {
    expect(resolveSettingsTab('pool')).toBe('pool')
    expect(resolveSettingsTab('data')).toBe('data')
  })

  it('maps old names to the new tabs', () => {
    expect(resolveSettingsTab('notifications')).toBe('alerts')
    expect(resolveSettingsTab('collector')).toBe('data')
  })

  it('falls back to devices', () => {
    expect(resolveSettingsTab(null)).toBe('devices')
    expect(resolveSettingsTab('nope')).toBe('devices')
  })
})

describe('polls and minutes', () => {
  it('converts with the poll interval', () => {
    expect(pollsToMinutes(3, 2)).toBe(6)
    expect(minutesToPolls(6, 2)).toBe(3)
  })

  it('rounds to whole polls and clamps to the backend range', () => {
    expect(minutesToPolls(7, 2, { min: 2, max: 20 })).toBe(4)
    expect(minutesToPolls(1, 2, { min: 2, max: 20 })).toBe(2)
    expect(minutesToPolls(500, 2, { min: 2, max: 20 })).toBe(20)
  })

  it('round-trips stored polls', () => {
    for (const interval of [1, 2, 5]) {
      for (let polls = 2; polls <= 20; polls++) {
        expect(minutesToPolls(pollsToMinutes(polls, interval), interval)).toBe(polls)
      }
    }
  })
})

describe('channels and dirty tabs', () => {
  it('lists only channels that can deliver', () => {
    expect(activeChannelNames({ telegram_enabled: true, telegram_chat_id: '1' })).toEqual([])
    expect(
      activeChannelNames({ ntfy_enabled: true, ntfy_url: 'https://ntfy.sh/x', discord_enabled: false }),
    ).toEqual(['ntfy'])
  })

  it('compares only the fields of the tab', () => {
    const saved = { pool_type: 'ckpool', energy_rate: 0.12 }
    expect(isTabDirty('pool', { ...saved, energy_rate: 0.3 }, saved)).toBe(false)
    expect(isTabDirty('data', { ...saved, energy_rate: 0.3 }, saved)).toBe(true)
    expect(isTabDirty('devices', { ...saved, pool_type: 'x' }, saved)).toBe(false)
  })
})

describe('Miners tab address', () => {
  it('opens the first tab for miners and devices', () => {
    expect(resolveSettingsTab('miners')).toBe('devices')
    expect(resolveSettingsTab('devices')).toBe('devices')
  })
})

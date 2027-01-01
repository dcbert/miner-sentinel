import { describe, expect, it } from 'vitest'
import {
  describeEvent,
  eventDetails,
  eventDevicePath,
  groupByDay,
  isHighlightEvent,
  isProblemEvent,
  sortBySeverity,
} from '@/lib/activity'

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

describe('block found', () => {
  it('is a highlight, never a problem', () => {
    const ev = { event_type: 'block_found', severity: 'critical' }
    expect(isProblemEvent(ev)).toBe(false)
    expect(isHighlightEvent(ev)).toBe(true)
  })
})

describe('user actions', () => {
  it('are neither highlights nor problems', () => {
    for (const event_type of ['user_reboot', 'fan_changed', 'user_added', 'tune_finished']) {
      expect(isHighlightEvent({ event_type, severity: 'info' })).toBe(false)
      expect(isProblemEvent({ event_type, severity: 'info' })).toBe(false)
    }
  })
})

describe('describeEvent', () => {
  const join = (d) => d.before + d.name + d.after

  it('splits the message around the miner name', () => {
    expect(describeEvent({ message: 'Rig is offline.', device_name: 'Rig' })).toEqual({
      before: '',
      name: 'Rig',
      after: ' is offline.',
    })
  })

  it('puts the name first when the message does not have it', () => {
    expect(join(describeEvent({ message: 'Auto-tune started', device_name: 'Rig' }))).toBe(
      'Rig: Auto-tune started',
    )
  })

  it('turns a control audit into words', () => {
    const d = describeEvent({
      event_type: 'fan_changed',
      message: 'OK: fan on Rig (bitaxe:a)',
      device_name: 'Rig',
      payload: { action: 'fan', success: true, user: 'satoshi', result: { params: { autofanspeed: 0, fanspeed: 80 } } },
    })
    expect(join(d)).toBe('Fan set to 80% on Rig by satoshi')
  })

  it('names the tuning profile', () => {
    const ev = {
      event_type: 'profile_changed',
      device_name: 'Rig',
      payload: { action: 'profile', success: true, result: { params: { profile: 'max_hash', label: 'Max hash' } } },
    }
    expect(join(describeEvent(ev))).toBe('Tuning profile set to max hash on Rig')
    expect(join(describeEvent({ ...ev, payload: { action: 'profile', success: false } }))).toBe(
      'Could not set the tuning profile on Rig',
    )
  })

  it('says when an action failed and keeps the reason for the details', () => {
    const ev = {
      event_type: 'user_reboot',
      message: 'FAILED: reboot on Rig (bitaxe:a) — timeout',
      device_name: 'Rig',
      payload: { action: 'reboot', success: false, error: 'timeout' },
    }
    expect(join(describeEvent(ev))).toBe('Could not restart Rig')
    expect(eventDetails(ev)).toEqual([['Error', 'timeout']])
  })

  it('keeps the message of an unknown type', () => {
    const d = describeEvent({ event_type: 'user_added', message: 'satoshi added the user hal.' })
    expect(join(d)).toBe('satoshi added the user hal.')
  })

  it('never shows the pool user', () => {
    const ev = {
      payload: { action: 'set_pool', result: { params: { stratumURL: 'pool.example', stratumUser: 'secret' } } },
    }
    expect(eventDetails(ev)).toEqual([['New pool', 'pool.example']])
  })
})

describe('groupByDay', () => {
  it('labels today, yesterday and older days', () => {
    const now = new Date(2026, 0, 10, 12)
    const at = (day, hour) => ({ created_at: new Date(2026, 0, day, hour).toISOString() })
    const days = groupByDay([at(10, 9), at(10, 1), at(9, 23), at(3, 8)], now)
    expect(days.map((d) => d.events.length)).toEqual([2, 1, 1])
    expect(days.slice(0, 2).map((d) => d.label)).toEqual(['Today', 'Yesterday'])
    expect(days[2].label).toContain('2026')
  })
})

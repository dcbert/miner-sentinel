import api from '@/lib/api'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import useMinerState, { readSettings } from '../controls/useMinerState'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))

const at = (seconds) => new Date(Date.now() + seconds * 1000).toISOString()
const reading = (recorded_at, control_state, hashrate_ghs = 1000) => ({
  latest_mining: { recorded_at, hashrate_ghs },
  latest_system: { control_state },
})
const state = (extra) => ({ fan: { mode: null, percent: 40 }, profile: null, paused: false, ...extra })

let details
async function start(first) {
  details = first
  const { result } = renderHook(() => useMinerState('avalon', 'a1', null))
  await waitFor(() => expect(result.current.loaded).toBe(true))
  return {
    result,
    next: async (data) => {
      details = data
      await act(() => result.current.reload())
    },
  }
}

beforeEach(() => {
  api.get.mockImplementation((url) =>
    Promise.resolve({ data: url.endsWith('/details/') ? details : { reachable: true } }))
})

describe('readSettings', () => {
  it('uses the control state when the miner has one', () => {
    const settings = readSettings('avalon', reading(at(0), {
      fan: { mode: 'fixed', percent: 55 }, profile: 'efficient', paused: true,
    }))
    expect(settings).toMatchObject({ fan: { mode: 'fixed', percent: 55 }, profile: 'efficient', mining: 'paused' })
  })

  it('reads the hashrate without a control state', () => {
    const settings = readSettings('avalon', reading(at(0), null))
    expect(settings).toMatchObject({ fan: { mode: null, percent: null }, profile: null, mining: 'running' })
  })
})

describe('useMinerState with a control state', () => {
  it('keeps a pause while the reading can be too old, then trusts the miner', async () => {
    const { result, next } = await start(reading(at(-60), state()))
    act(() => result.current.remember('mining', 'paused'))
    await next(reading(at(5), state(), 0))
    expect(result.current.settings.mining).toBe('paused')
    await next(reading(at(60), state({ paused: true })))
    expect(result.current.settings.mining).toBe('paused')
    await next(reading(at(120), state()))
    expect(result.current.settings.mining).toBe('running')
    expect(result.current.pauseIgnored).toBe(false)
  })

  it('goes back to an unknown fan mode and profile instead of guessing', async () => {
    const { result, next } = await start(reading(at(-60), state()))
    act(() => {
      result.current.remember('fan', { mode: 'fixed', percent: 70, rpm: null })
      result.current.remember('profile', 'quiet')
    })
    await next(reading(at(5), state()))
    expect(result.current.settings).toMatchObject({ fan: { mode: 'fixed', percent: 70 }, profile: 'quiet' })
    await next(reading(at(60), state({ fan: { mode: null, percent: 70 } })))
    expect(result.current.settings).toMatchObject({ fan: { mode: null, percent: 70 }, profile: null })
  })
})

describe('useMinerState with a browser clock that is wrong', () => {
  it.each([-3600, 3600])('compares readings with the server time (%i s)', async (offset) => {
    const { result, next } = await start(reading(at(offset - 60), state()))
    act(() => result.current.remember('mining', 'paused', Date.now() + offset * 1000))
    await next(reading(at(offset + 5), state()))
    expect(result.current.settings.mining).toBe('paused')
    await next(reading(at(offset + 60), state()))
    expect(result.current.settings.mining).toBe('running')
  })
})

describe('useMinerState without a control state', () => {
  it('keeps a pause while the average hashrate falls', async () => {
    const { result, next } = await start(reading(at(-60), null))
    act(() => result.current.remember('mining', 'paused'))
    await next(reading(at(60), null))
    expect(result.current.settings.mining).toBe('paused')
    await next(reading(at(120), null, 0))
    expect(result.current.settings.mining).toBe('idle')
  })
})

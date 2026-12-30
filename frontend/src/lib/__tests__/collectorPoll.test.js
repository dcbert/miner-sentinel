import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '@/lib/api'
import { describePollResult, runCollectorPoll } from '@/lib/collectorPoll'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const run = () => runCollectorPoll({ intervalMs: 0 })
const status = (data) => api.get.mockResolvedValueOnce({ data })

describe('runCollectorPoll', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.post.mockResolvedValue({ data: { poll_id: 3 } })
  })

  it('waits until the requested poll has finished', async () => {
    status({ poll_running: true, last_poll: { id: 2, outcome: 'success' } })
    api.get.mockRejectedValueOnce(new Error('busy'))
    status({ poll_running: false, last_poll: { id: 3, outcome: 'partial' } })

    await expect(run()).resolves.toMatchObject({ id: 3, outcome: 'partial' })
    expect(api.get).toHaveBeenCalledTimes(3)
  })

  it('reports a poll that the collector forgot', async () => {
    status({ poll_running: false, last_poll: null })
    await expect(run()).resolves.toEqual({ outcome: 'lost' })
  })

  it('reports a poll that could not start', async () => {
    api.post.mockRejectedValue(new Error('503'))
    await expect(run()).resolves.toEqual({ outcome: 'not_started' })
  })
})

describe('describePollResult', () => {
  it.each([
    ['success', 2, 'ok', 'Poll finished. 2 of 2 miners answered.'],
    ['partial', 1, 'warning', 'Poll finished with problems. 1 of 2 miners answered.'],
    ['failed', 0, 'critical', 'Poll failed. 0 of 2 miners answered.'],
  ])('%s', (outcome, answered, tone, text) => {
    expect(describePollResult({ outcome, devices_answered: answered, devices_total: 2 })).toEqual({
      status: tone,
      text,
    })
  })
})

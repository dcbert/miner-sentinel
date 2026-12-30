import api from '@/lib/api'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Starts a manual poll and waits for its result on the status endpoint.
 * @returns {Promise<{outcome: string, devices_answered?: number, devices_total?: number, error?: string}>}
 */
export async function runCollectorPoll({ intervalMs = 2000, timeoutMs = 5 * 60 * 1000 } = {}) {
  let pollId
  try {
    pollId = (await api.post('/api/settings/collector/poll/')).data?.poll_id
  } catch {
    return { outcome: 'not_started' }
  }
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await sleep(intervalMs)
    const data = await api.get('/api/settings/collector/status/').then((res) => res.data, () => null)
    if (!data) continue
    if (data.last_poll?.id >= pollId) return data.last_poll
    // A restarted collector forgets the poll
    if (data.poll_running === false) return { outcome: 'lost' }
  }
  return { outcome: 'timeout' }
}

export const answeredText = (answered, total) =>
  `${answered} of ${total} ${total === 1 ? 'miner' : 'miners'} answered`

export function describePollResult(result) {
  const { outcome, devices_answered: answered, devices_total: total, error } = result
  const count = total ? `${answeredText(answered, total)}.` : ''
  const detail = error ? `Error: ${error}` : ''
  const text = (...parts) => parts.filter(Boolean).join(' ')
  switch (outcome) {
    case 'success':
      return { status: 'ok', text: text('Poll finished.', count) }
    case 'partial':
      return { status: 'warning', text: text('Poll finished with problems.', count, detail) }
    case 'failed':
      return { status: 'critical', text: text('Poll failed.', count, detail) }
    case 'no_devices':
      return { status: 'warning', text: 'Poll finished. No miner is enabled.' }
    case 'timeout':
      return { status: 'warning', text: 'The poll is still running. Check the status again later.' }
    case 'lost':
      return { status: 'critical', text: 'The collector restarted and the poll result is lost. Try again.' }
    default:
      return { status: 'critical', text: 'Could not start the poll. The data collector is unavailable.' }
  }
}

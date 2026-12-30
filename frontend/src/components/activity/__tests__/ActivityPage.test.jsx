import api from '@/lib/api'
import { TimeRangeProvider, useTimeRange } from '@/lib/TimeRangeContext'
import ActivityPage from '@/pages/ActivityPage'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const event = (id, extra) => ({
  id,
  event_type: 'device_offline',
  severity: 'critical',
  is_open: true,
  device_make: 'bitaxe',
  device_key: 'a',
  device_name: 'Rig',
  message: 'Rig is offline.',
  created_at: new Date().toISOString(),
  ...extra,
})

let feed
let calls
let setPreset
let location

beforeEach(() => {
  localStorage.clear()
  calls = []
  feed = () => Promise.resolve({ data: { results: [event(1)], open_count: 1 } })
  api.post.mockReset().mockResolvedValue({ data: {} })
  api.get.mockReset().mockImplementation((url, config) => {
    if (url === '/api/activity/') {
      calls.push(config.params)
      return feed(config.params)
    }
    if (url === '/api/devices/') {
      return Promise.resolve({ data: [{ make: 'bitaxe', device_id: 'a', device_name: 'Rig' }] })
    }
    return Promise.resolve({ data: {} })
  })
})

function Probe() {
  setPreset = useTimeRange().setPreset
  location = useLocation()
  return null
}

const renderPage = (path = '/activity') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TimeRangeProvider>
        <Probe />
        <ActivityPage />
      </TimeRangeProvider>
    </MemoryRouter>,
  )

const last = () => calls.at(-1)

describe('ActivityPage', () => {
  it('asks for every open problem without a time range', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(last()).toEqual({ open: 'true', kind: 'problem', limit: 200 })
    expect(screen.getByRole('img', { name: 'Critical' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rig' })).toHaveAttribute('href', '/devices/bitaxe/a')
  })

  it('keeps filter and miner in the URL and sends the range', async () => {
    renderPage()
    await screen.findByRole('link', { name: 'Rig' })
    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    await userEvent.selectOptions(screen.getByLabelText('Miner'), 'bitaxe:a')
    expect(location.search).toBe('?filter=all&miner=bitaxe%3Aa')
    await waitFor(() => expect(last()).toMatchObject({ kind: 'all', make: 'bitaxe', device_id: 'a' }))
    const hours = (p) => Math.round((Date.now() - new Date(p.since)) / 3600000)
    expect(hours(last())).toBe(24)
    act(() => setPreset('7d'))
    await waitFor(() => expect(hours(last())).toBe(168))
    expect(last()).not.toHaveProperty('until')
    expect(screen.getByText(/Showing: Last 7 days/)).toBeInTheDocument()
  })

  it('sends both ends of a custom range', async () => {
    localStorage.setItem(
      'minersentinel.timeRange',
      JSON.stringify({ mode: 'custom', from: '2026-01-01T00:00:00.000Z', to: '2026-01-03T00:00:00.000Z' }),
    )
    renderPage('/activity?filter=highlights')
    await screen.findByText('No highlights in this range')
    expect(last()).toMatchObject({ since: '2026-01-01T00:00:00.000Z', until: '2026-01-03T00:00:00.000Z' })
  })

  it('offers actions only on open problems', async () => {
    feed = () =>
      Promise.resolve({
        data: { results: [event(1), event(2, { is_open: false, message: 'Rig was offline.' })], open_count: 1 },
      })
    renderPage('/activity?filter=all')
    await screen.findByRole('img', { name: 'Critical, closed' })
    expect(screen.getAllByRole('button', { name: 'Done' })).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Snooze 1h' }))
    expect(api.post).toHaveBeenCalledWith('/api/activity/1/snooze/', { minutes: 60 })
  })

  it('says when an action fails', async () => {
    api.post.mockRejectedValue(new Error('no'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not mark this alert as done')
  })

  it('loads more', async () => {
    feed = ({ limit }) =>
      Promise.resolve({
        data: { results: Array.from({ length: Math.min(limit, 60) }, (_, i) => event(i)), open_count: 0 },
      })
    renderPage('/activity?filter=all')
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(last().limit).toBe(100))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument())
  })

  it('shows an error with Retry, not an empty list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    feed = () => Promise.reject(new Error('down'))
    renderPage()
    const retry = await screen.findByRole('button', { name: 'Retry' })
    expect(screen.queryByText('Nothing needs attention')).not.toBeInTheDocument()
    feed = () => Promise.resolve({ data: { results: [], open_count: 0 } })
    await userEvent.click(retry)
    expect(await screen.findByText('Nothing needs attention')).toBeInTheDocument()
  })
})

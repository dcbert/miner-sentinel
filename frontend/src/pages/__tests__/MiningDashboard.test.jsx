import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MiningDashboard from '../MiningDashboard'

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}))

vi.mock('@/components/mining/PoolTab', () => ({ default: () => <p>pool content</p> }))

const now = () => new Date().toISOString()
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString()

const miner = (id, name, extra = {}) => ({
  id,
  make: 'bitaxe',
  device_id: `m${id}`,
  name,
  ip_address: `192.0.2.${id}`,
  is_active: true,
  last_seen_at: now(),
  error_message: null,
  hashrate_ghs: 1000 + id,
  expected_hashrate_ghs: 1000,
  temperature_c: 55,
  power_watts: 18,
  efficiency_j_per_th: 18,
  shares_accepted: 42,
  sparkline: [],
  ...extra,
})

const summaryOf = (miners, extra = {}) => ({
  newest_sample_at: now(),
  polling_interval_minutes: 2,
  temperature_limit_c: 80,
  fleet: { enabled: miners.length, online: miners.length, hashrate_ghs: 107000, power_watts: 1870 },
  miners,
  ...extra,
})

const fail = () => Promise.reject(new Error('down'))

function mockApi({ summary, firmware = { devices: [] }, collector = { reachable: true }, advisor = [] }) {
  api.get.mockImplementation((url) => {
    if (url === '/api/miners/summary/') return summary ? Promise.resolve({ data: summary }) : fail()
    if (url === '/api/firmware/') return Promise.resolve({ data: firmware })
    if (url === '/api/settings/collector/status/') return Promise.resolve({ data: collector })
    if (url === '/api/advisor/') return Promise.resolve({ data: { suggestions: advisor } })
    return fail()
  })
}

let location
function Location() {
  location = useLocation()
  return null
}

function renderPage(entry = '/mining') {
  return render(
    <ThemeProvider defaultTheme="dark" storageKey="test-theme">
      <MemoryRouter initialEntries={[entry]}>
        <MiningDashboard />
        <Location />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

const two = [miner(1, 'Alpha'), miner(2, 'Beta', { make: 'avalon' })]
const many = [1, 2, 3, 4, 5, 6, 7].map((i) => miner(i, `Miner-${i}`))
const names = () => within(screen.getByRole('table')).getAllByRole('link').map((a) => a.textContent)

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  window.innerWidth = 1024
})

describe('Mining page', () => {
  it('shows one line of fleet numbers and the age of the newest reading', async () => {
    mockApi({ summary: summaryOf(two) })
    renderPage()

    expect(await screen.findByText('2 of 2 online')).toBeInTheDocument()
    expect(screen.getByText('107 TH/s')).toBeInTheDocument()
    expect(screen.getByText('1.87 kW')).toBeInTheDocument()
    expect(screen.getByText(/Newest reading just now/)).toBeInTheDocument()
    const urls = api.get.mock.calls.map(([url]) => url)
    expect(urls.filter((u) => /\/api\/(pool|mining|hardware|devices|metrics)\//.test(u))).toEqual([])
  })

  it('shows a skeleton, not zeros, before the first answer', () => {
    api.get.mockImplementation(() => new Promise(() => {}))
    renderPage()

    expect(screen.getByRole('status', { name: 'Loading miners' })).toBeInTheDocument()
    expect(screen.queryByText(/of \d+ online/)).not.toBeInTheDocument()
    expect(screen.queryByText('No miners yet')).not.toBeInTheDocument()
  })

  it('shows an error with Retry, not an empty fleet, when the first load fails', async () => {
    mockApi({ summary: null })
    renderPage()
    expect(await screen.findByText('Could not load your miners')).toBeInTheDocument()
    expect(screen.queryByText('No miners yet')).not.toBeInTheDocument()

    mockApi({ summary: summaryOf(two) })
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Alpha')).toBeInTheDocument()
  })

  it('keeps the old values when a refresh fails', async () => {
    mockApi({ summary: summaryOf(two) })
    renderPage()
    await screen.findByText('2 of 2 online')

    mockApi({ summary: null })
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(screen.getByText('2 of 2 online')).toBeInTheDocument()
    expect(screen.queryByText('Could not load your miners')).not.toBeInTheDocument()
  })

  it('points to Settings without miners', async () => {
    mockApi({ summary: summaryOf([]) })
    renderPage()
    expect(await screen.findByText('No miners yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Settings' })).toBeInTheDocument()
  })

  it('warns when the collector is down', async () => {
    mockApi({ summary: summaryOf(two), collector: { reachable: false } })
    renderPage()
    expect(await screen.findByText('The data collector is not responding.')).toBeInTheDocument()
  })

  it('uses cards up to 6 miners and the table above that', async () => {
    mockApi({ summary: summaryOf(two) })
    const { unmount } = renderPage()
    await screen.findByText('Alpha')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    unmount()

    mockApi({ summary: summaryOf(many) })
    renderPage()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('keeps the view in the URL', async () => {
    mockApi({ summary: summaryOf(two) })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Table view' }))
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(location.search).toBe('?view=table')
  })

  it('always uses the compact rows on a phone', async () => {
    window.innerWidth = 390
    mockApi({ summary: summaryOf(two) })
    renderPage('/mining?view=cards')
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('sorts by a column from the URL and returns to the default order', async () => {
    const list = [miner(1, 'Cool', { temperature_c: 40 }), miner(2, 'Hot', { temperature_c: 70 })]
    mockApi({ summary: summaryOf(list) })
    renderPage('/mining?view=table')
    await screen.findByRole('table')
    expect(names()).toEqual(['Hot', 'Cool'])

    const header = screen.getByRole('button', { name: 'Temp' })
    await userEvent.click(header)
    expect(location.search).toBe('?view=table&sort=temperature_c')
    await userEvent.click(header)
    expect(location.search).toBe('?view=table&sort=temperature_c&dir=asc')
    expect(names()).toEqual(['Cool', 'Hot'])
    await userEvent.click(header)
    expect(location.search).toBe('?view=table')
  })

  it('filters by status, make and search and keeps them in the URL', async () => {
    const list = [
      ...two,
      miner(3, 'Gone', { last_seen_at: hoursAgo(3), error_message: 'connection refused' }),
      miner(4, 'Paused', { is_active: false }),
    ]
    mockApi({ summary: summaryOf(list) })
    renderPage('/mining?status=offline&view=table')
    expect(await screen.findAllByText('Gone')).not.toHaveLength(0)
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Make' }), 'avalon')
    expect(screen.queryByText('Gone')).not.toBeInTheDocument()
    expect(screen.getAllByText('Beta').length).toBeGreaterThan(0)

    await userEvent.type(screen.getByRole('textbox', { name: 'Search miners' }), 'zzz')
    expect(screen.getByText('No miners match the filters')).toBeInTheDocument()
    expect(location.search).toBe('?view=table&make=avalon&search=zzz')

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(location.search).toBe('?view=table')
  })

  it('keeps stale miners under Online and disabled miners only under All', async () => {
    const list = [miner(1, 'Old', { last_seen_at: hoursAgo(0.5) }), miner(2, 'Paused', { is_active: false })]
    mockApi({ summary: summaryOf(list) })
    renderPage('/mining?status=online&view=table')
    expect(await screen.findAllByText('Old')).not.toHaveLength(0)
    expect(screen.queryByText('Paused')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getAllByText('Paused').length).toBeGreaterThan(0)
  })

  it.each(['table', 'cards'])('shows duration, last value and error of an offline miner in the %s view', async (view) => {
    const list = [
      miner(1, 'Gone', { last_seen_at: hoursAgo(3), error_message: 'connection refused', hashrate_ghs: 450.5 }),
      miner(2, 'Paused', { is_active: false }),
    ]
    mockApi({ summary: summaryOf(list) })
    renderPage(`/mining?view=${view}`)

    expect(await screen.findAllByText('Offline 3h')).not.toHaveLength(0)
    expect(screen.getAllByText(/last 451 GH\/s/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('connection refused').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Disabled').length).toBeGreaterThan(0)
  })

  it('marks a miner with a firmware update', async () => {
    const firmware = { devices: [{ make: 'bitaxe', device_id: 'm1', state: 'update_available', latest_version: 'v3' }] }
    mockApi({ summary: summaryOf(two), firmware })
    renderPage()
    expect(await screen.findByTitle('Firmware v3 available')).toBeInTheDocument()
  })

  it('mounts the pool tab only when it is open and keeps it in the URL', async () => {
    mockApi({ summary: summaryOf(two) })
    renderPage()
    await screen.findByText('Alpha')
    expect(screen.queryByText('pool content')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Pool' }))
    expect(screen.getByText('pool content')).toBeInTheDocument()
    expect(location.search).toBe('?tab=pool')
  })

  it('opens the pool tab from the URL, also when the miners cannot be loaded', async () => {
    mockApi({ summary: null })
    renderPage('/mining?tab=pool')
    expect(screen.getByText('pool content')).toBeInTheDocument()
  })

  it('opens suggestions below the list and names the action in the confirm dialog', async () => {
    const advisor = [
      {
        kind: 'high_temp',
        title: 'Alpha at 86°C',
        device: { make: 'bitaxe', device_id: 'm1', name: 'Alpha' },
        actions: [{ label: 'Reboot', confirm: true, control: { action: 'reboot' } }],
      },
    ]
    mockApi({ summary: summaryOf(two), advisor })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /1 suggestion/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Reboot' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Reboot' })).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('refreshes when the tab becomes visible again', async () => {
    mockApi({ summary: summaryOf(two) })
    renderPage()
    await screen.findByText('Alpha')

    mockApi({ summary: summaryOf([miner(3, 'Gamma')]) })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    const spy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60000)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    spy.mockRestore()
    await waitFor(() => expect(screen.getByText('Gamma')).toBeInTheDocument())
  })
})

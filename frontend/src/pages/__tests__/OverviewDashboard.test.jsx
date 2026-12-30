import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { AuthProvider } from '@/lib/AuthContext'
import { TimeRangeProvider, useTimeRange } from '@/lib/TimeRangeContext'
import { TIME_RANGE_STORAGE_KEY } from '@/lib/timeRange'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OverviewDashboard from '../OverviewDashboard'

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}))

const mockAnalytics = {
  best_share: { device: { difficulty: 123456789 }, pool: { difficulty: 987654321 } },
  overview: {
    active_devices: 2,
    online_devices: 2,
    enabled_devices: 2,
    total_devices: 4,
    offline_devices: 0,
    inactive_devices: 2,
    bitaxe_devices: 1,
    avalon_devices: 1,
    devices_by_make: { bitaxe: 3, avalon: 1 },
  },
  mining: {
    current: {
      total_hashrate_ghs: 1234.56,
      acceptance_rate: 98.7,
      total_shares_accepted: 45678,
    },
    period: {
      hashrate_stability: 99.2,
      best_share_difficulty: 123456789,
      last_best_share_time: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    },
    efficiency: {},
  },
  hardware: {
    current: {
      total_power_watts: 850,
      avg_temperature_c: 58,
    },
    period: {},
    health: {
      power_efficiency_gh_per_watt: 1.45,
    },
  },
  pool: {
    current: {
      best_share: 987654321,
      best_share_time: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    },
    performance: {},
  },
  trends: {
    hourly_hashrate: [],
    hourly_hardware: [],
  },
}

const now = () => new Date().toISOString()

const miner = (id, extra = {}) => ({
  id,
  make: 'bitaxe',
  device_id: `m${id}`,
  name: `Miner ${id}`,
  is_active: true,
  last_seen_at: now(),
  error_message: null,
  recorded_at: now(),
  hashrate_ghs: 500 + id,
  expected_hashrate_ghs: 500,
  temperature_c: 55,
  power_watts: 17,
  sparkline: [],
  ...extra,
})

const summaryOf = (miners, fleet = {}) => ({
  newest_sample_at: now(),
  polling_interval_minutes: 2,
  temperature_limit_c: 80,
  fleet: {
    enabled: miners.length,
    online: miners.length,
    offline: 0,
    disabled: 0,
    hashrate_ghs: 1234.56,
    expected_hashrate_ghs: 1300,
    power_watts: 850,
    efficiency_j_per_th: 17.5,
    energy_cost_per_day: 5.38,
    energy_currency: 'USD',
    ...fleet,
  },
  miners,
})

const healthy = { reachable: true, status: 'healthy' }

function renderWithProviders(
  ui,
  { analytics = mockAnalytics, summary = summaryOf([miner(1), miner(2)]), events = [], collector = healthy, firmware } = {},
) {
  localStorage.setItem('sessionToken', 'test-token-123')

  const answer = (data) => (data ? Promise.resolve({ data }) : Promise.reject(new Error('Network error')))
  api.get.mockImplementation((url, config) => {
    if (url === '/api/miners/summary/') return answer(summary)
    if (url === '/api/overview/analytics/') return answer(analytics)
    if (url === '/api/activity/') {
      if (events === null) return answer(null)
      const open = config?.params?.open === 'true'
      return answer({ results: open ? events : [], critical_open_count: 0 })
    }
    if (url === '/api/settings/collector/status/') return answer(collector)
    if (url === '/api/firmware/') return answer(firmware || {})
    return answer({})
  })

  return render(
    <MemoryRouter initialEntries={['/']}>
      <ThemeProvider defaultTheme="dark" storageKey="test-theme">
        <AuthProvider>
          <TimeRangeProvider>{ui}</TimeRangeProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

const analyticsCalls = () => api.get.mock.calls.filter(([url]) => url === '/api/overview/analytics/')

const alertEvent = (id, extra = {}) => ({
  id,
  event_type: 'temperature_high',
  severity: 'critical',
  device_make: 'bitaxe',
  device_key: 'm1',
  device_name: 'Miner 1',
  message: 'Miner 1 at 84°C (threshold 80°C)',
  payload: { temperature_c: 84, threshold_c: 80 },
  created_at: now(),
  ...extra,
})

describe('OverviewDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('answers how the fleet is doing, with each number once', async () => {
    renderWithProviders(<OverviewDashboard />)

    const status = await screen.findByRole('region', { name: 'Fleet status' })
    expect(within(status).getByRole('link', { name: '2 of 2 online' })).toBeInTheDocument()
    expect(within(status).getByText('95% of expected')).toBeInTheDocument()
    expect(within(status).getByText('$5.38 a day')).toBeInTheDocument()
    expect(within(status).getByText(/Data from/)).toBeInTheDocument()
    expect(await within(status).findByRole('button', { name: 'How Best share is calculated' })).toBeInTheDocument()
    expect(screen.getAllByText('1.23 TH/s')).toHaveLength(1)
    expect(screen.getAllByText('850 W')).toHaveLength(1)
    expect(await screen.findByText(/98.7% of all shares accepted/)).toBeInTheDocument()
    expect(await screen.findByText('Nothing needs attention.')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Miner 1' })[0]).toHaveAttribute('href', '/devices/bitaxe/m1')
  })

  it('lists one row per problem with a plain sentence and the name once', async () => {
    const hot = miner(1, { temperature_c: 84 })
    const gone = miner(2, { error_message: 'timed out', last_seen_at: '2020-01-01T00:00:00Z' })
    renderWithProviders(<OverviewDashboard />, {
      summary: summaryOf([hot, gone], { online: 1, offline: 1 }),
      events: [alertEvent(1)],
    })

    const list = await screen.findByRole('region', { name: 'Needs attention (2)' })
    expect(within(list).getByText('84 °C, your limit is 80 °C')).toBeInTheDocument()
    // No alert exists for the offline miner, the page still names it
    expect(within(list).getByText('Offline, no answer from the miner')).toBeInTheDocument()
    expect(within(list).getAllByRole('link', { name: 'Miner 1' })).toHaveLength(1)
    expect(screen.queryByText('Nothing needs attention.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '1 of 2 online' })).toHaveAttribute('href', '/mining?status=offline')
  })

  it('shows five problems and links to the rest', async () => {
    renderWithProviders(<OverviewDashboard />, {
      events: [1, 2, 3, 4, 5, 6, 7].map((id) => alertEvent(id)),
    })

    const list = await screen.findByRole('region', { name: 'Needs attention (7)' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    expect(within(list).getByRole('link', { name: '2 more in Activity' })).toHaveAttribute('href', '/activity')
  })

  it('does not call the fleet calm when the alerts cannot be loaded', async () => {
    renderWithProviders(<OverviewDashboard />, { events: null })

    expect(await screen.findByText('Could not load the open alerts.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing needs attention.')).not.toBeInTheDocument()
  })

  it('shows 10 of more than 12 miners', async () => {
    renderWithProviders(<OverviewDashboard />, {
      summary: summaryOf(Array.from({ length: 30 }, (_, i) => miner(i + 1))),
    })

    expect(await screen.findByRole('link', { name: 'All 30 miners' })).toHaveAttribute('href', '/mining')
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(11)
  })

  it('warns first when the collector does not answer', async () => {
    renderWithProviders(<OverviewDashboard />, { collector: { reachable: false, status: 'unreachable' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('The data collector is not responding. Values are from')
    expect(screen.queryByText(/^Data from/)).not.toBeInTheDocument()
  })

  it('keeps one quiet line for firmware updates', async () => {
    renderWithProviders(<OverviewDashboard />, { firmware: { updates_available: 2 } })

    expect(await screen.findByText(/2 firmware updates available/)).toBeInTheDocument()
  })

  it('asks for the stored time range', async () => {
    localStorage.setItem(TIME_RANGE_STORAGE_KEY, JSON.stringify({ mode: 'preset', key: '7d' }))
    renderWithProviders(<OverviewDashboard />)

    await waitFor(() => expect(analyticsCalls().length).toBeGreaterThanOrEqual(1))
    expect(analyticsCalls().at(-1)[1].params).toMatchObject({ hours: 168, days: 7 })
  })

  it('keeps the miners when the charts fail', async () => {
    renderWithProviders(<OverviewDashboard />, { analytics: null })

    expect(await screen.findByText('Could not load the charts')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Miner 1' })).not.toHaveLength(0)
  })

  it('keeps the charts when the miners fail, and retries', async () => {
    renderWithProviders(<OverviewDashboard />, { summary: null })

    expect(await screen.findByText('Could not load your miners')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Temperature and power' })).toBeInTheDocument()
    const before = api.get.mock.calls.filter(([url]) => url === '/api/miners/summary/').length
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    await waitFor(() =>
      expect(api.get.mock.calls.filter(([url]) => url === '/api/miners/summary/').length).toBe(before + 1),
    )
  })

  it('shows one error state when both fail', async () => {
    renderWithProviders(<OverviewDashboard />, { summary: null, analytics: null })

    expect(await screen.findByText('Unable to load overview')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })
})

describe('OverviewDashboard stale answers', () => {
  let timeRange
  function WithRange() {
    timeRange = useTimeRange()
    return <OverviewDashboard />
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  const refreshLater = async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 130000)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    clock.mockRestore()
  }

  it('never says that nothing needs attention while the alerts cannot be loaded', async () => {
    renderWithProviders(<OverviewDashboard />, { events: null })
    expect(await screen.findByText('Could not load the open alerts.')).toBeInTheDocument()

    await refreshLater()

    expect(screen.getByText('Could not load the open alerts.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing needs attention.')).not.toBeInTheDocument()
  })

  it('does not show the numbers of the old range under a new one', async () => {
    const period = { ...mockAnalytics.mining.period, fleet_peak_hashrate_ghs: 7777 }
    const analytics = { ...mockAnalytics, mining: { ...mockAnalytics.mining, period } }
    renderWithProviders(<WithRange />, { analytics })
    expect(await screen.findByText('7.78 TH/s')).toBeInTheDocument()

    const answered = api.get.getMockImplementation()
    api.get.mockImplementation((url, config) =>
      url === '/api/overview/analytics/' ? Promise.reject(new Error('down')) : answered(url, config),
    )
    await act(async () => timeRange.setPreset('7d'))

    expect(await screen.findByText('Could not load the charts')).toBeInTheDocument()
    expect(screen.queryByText('7.78 TH/s')).not.toBeInTheDocument()
  })

  it('asks for the incidents of a custom range up to its end', async () => {
    renderWithProviders(<WithRange />)
    await screen.findAllByText('Miner 1')

    const from = new Date(Date.now() - 3 * 86400000)
    const to = new Date(Date.now() - 2 * 86400000)
    await act(async () => {
      timeRange.setCustomRange(from, to)
    })

    const incidents = api.get.mock.calls.filter(([url, config]) => url === '/api/activity/' && config.params.kind === 'all')
    expect(incidents.at(-1)[1].params).toMatchObject({ since: from.toISOString(), until: to.toISOString() })
    expect(incidents[0][1].params.until).toBeUndefined()
  })
})

import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { AuthProvider } from '@/lib/AuthContext'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { TIME_RANGE_STORAGE_KEY } from '@/lib/timeRange'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

function renderWithProviders(ui, { analytics = mockAnalytics, activity = {} } = {}) {
  localStorage.setItem('sessionToken', 'test-token-123')

  const getMock = api.get
  getMock.mockImplementation((url) => {
    if (url.includes('/api/auth/user/')) {
      return Promise.resolve({ data: { authenticated: true, user: { id: 1, username: 'test' } } })
    }
    if (url.includes('/api/overview/analytics/')) {
      return Promise.resolve({ data: analytics })
    }
    if (url.includes('/api/activity/')) {
      return Promise.resolve({
        data: { results: [], open_count: 0, critical_open_count: 0, ...activity },
      })
    }
    if (url.includes('/api/settings/collector/status/')) {
      return Promise.resolve({
        data: {
          reachable: true,
          status: 'healthy',
          next_run: null,
          last_success_at: new Date().toISOString(),
        },
      })
    }
    return Promise.resolve({ data: {} })
  })

  return render(
    <MemoryRouter initialEntries={['/']}>
      <ThemeProvider defaultTheme="dark" storageKey="test-theme">
        <AuthProvider>
          <TimeRangeProvider>
            {ui}
          </TimeRangeProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

describe('OverviewDashboard (smoke + global time range)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('renders metrics and loads analytics without local PeriodSelector', async () => {
    renderWithProviders(<OverviewDashboard />)

    expect(await screen.findByText('2 of 2 online')).toBeInTheDocument()
    // Default global range is last 24 hours
    expect(screen.queryAllByText(/last 24 hours/i).length).toBeGreaterThan(0)

    await waitFor(() => {
      expect(screen.queryAllByText(/Total Hashrate/i).length).toBeGreaterThan(0)
    })

    expect(screen.queryAllByText(/1.23 TH\/s/i).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/Best Share/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Updated/i)).toBeInTheDocument()
  })

  it('says everything is fine when all enabled devices are online and no alerts are open', async () => {
    renderWithProviders(<OverviewDashboard />)

    const strip = await screen.findByRole('region', { name: 'Fleet status' })
    expect(within(strip).getByText('2 of 2 online')).toHaveClass('text-status-online-fg')
    expect(within(strip).getByText('All systems normal')).toBeInTheDocument()
    expect(within(strip).queryByText(/offline$/)).not.toBeInTheDocument()
    expect(within(strip).queryByText(/alerts?$/)).not.toBeInTheDocument()
    expect(within(strip).getByText('1.23 TH/s')).toBeInTheDocument()
    expect(within(strip).getByText('850 W')).toBeInTheDocument()
  })

  it('shows offline and alert chips that link to their lists', async () => {
    renderWithProviders(<OverviewDashboard />, {
      analytics: {
        ...mockAnalytics,
        overview: { ...mockAnalytics.overview, enabled_devices: 3, online_devices: 2, offline_devices: 1 },
      },
      activity: { open_count: 3, critical_open_count: 0 },
    })

    const strip = await screen.findByRole('region', { name: 'Fleet status' })
    expect(within(strip).getByText('2 of 3 online')).not.toHaveClass('text-status-online-fg')
    expect(within(strip).getByText('1 offline').closest('a')).toHaveAttribute('href', '/mining?status=offline')
    const alerts = within(strip).getByText('3 alerts').closest('a')
    expect(alerts).toHaveAttribute('href', '/activity')
    expect(alerts).toHaveClass('text-status-warning-fg')
    expect(within(strip).queryByText('All systems normal')).not.toBeInTheDocument()
  })

  it('marks alerts critical when any open alert is critical', async () => {
    renderWithProviders(<OverviewDashboard />, { activity: { open_count: 2, critical_open_count: 1 } })

    const strip = await screen.findByRole('region', { name: 'Fleet status' })
    expect(within(strip).getByText('2 alerts').closest('a')).toHaveClass('text-status-critical-fg')
  })

  it('refetches analytics when stored time range is 7d', async () => {
    localStorage.setItem(
      TIME_RANGE_STORAGE_KEY,
      JSON.stringify({ mode: 'preset', key: '7d' }),
    )
    renderWithProviders(<OverviewDashboard />)

    await screen.findByText('2 of 2 online')

    await waitFor(() => {
      const calls = api.get.mock.calls.filter(([url]) => url.includes('/api/overview/analytics/'))
      expect(calls.length).toBeGreaterThanOrEqual(1)
      const lastCall = calls[calls.length - 1]
      expect(lastCall[1].params).toMatchObject({ hours: 168, days: 7 })
      expect(lastCall[1].params.from).toBeTruthy()
      expect(lastCall[1].params.to).toBeTruthy()
    })

    expect(screen.queryAllByText(/last 7 days/i).length).toBeGreaterThan(0)
  })

  it('shows error state when analytics fetch fails', async () => {
    api.get.mockImplementation((url) => {
      if (url.includes('/api/auth/user/')) {
        return Promise.resolve({ data: { authenticated: true, user: null } })
      }
      if (url.includes('/api/overview/analytics/')) {
        return Promise.reject(new Error('Network error'))
      }
      return Promise.resolve({ data: {} })
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <ThemeProvider defaultTheme="dark" storageKey="test-theme">
          <AuthProvider>
            <TimeRangeProvider>
              <OverviewDashboard />
            </TimeRangeProvider>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Unable to load overview/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })
})

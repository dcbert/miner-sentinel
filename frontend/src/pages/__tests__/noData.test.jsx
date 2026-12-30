import api from '@/lib/api'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsDashboard from '../AnalyticsDashboard'
import OverviewDashboard from '../OverviewDashboard'

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(() => Promise.resolve({ data: {} })),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}))

const offlineOverview = {
  overview: { online_devices: 0, enabled_devices: 2, total_devices: 2, offline_devices: 2 },
  mining: {
    current: { total_hashrate_ghs: null, acceptance_rate: null, total_shares_accepted: null },
    period: { hashrate_stability: null, max_hashrate_ghs: null },
    efficiency: { shares_per_hour: null },
  },
  hardware: {
    current: { total_power_watts: null, avg_temperature_c: null },
    period: { avg_temperature_c: null },
    health: { power_efficiency_gh_per_watt: null },
  },
  pool: { current: {}, performance: {} },
  trends: {},
}

const offlineAnalytics = {
  best_difficulty_prediction: {
    current_hashrate_ghs: null,
    all_time_best_difficulty: null,
    all_time_best_formatted: null,
    expected_time_to_beat: { hours: null, days: null, formatted: null },
    probability_to_beat_current_best: { '1_hour': null, '24_hours': null, '7_days': null },
  },
  energy_analysis: { current_power_watts: null, devices: [] },
  cost_analysis: {
    settings: { energy_rate: 0.12, energy_currency: 'USD', show_revenue_stats: true },
    energy_costs: { daily_cost: null, monthly_cost: null, yearly_cost: null },
    mining_revenue: { daily_revenue: null, daily_btc: null },
    profitability: { daily_profit: null, monthly_profit: null, is_profitable: null },
  },
  device_comparison: { devices: [] },
  historical_best_shares: { top_10: [] },
}

function renderPage(page, data, path = '/') {
  api.get.mockImplementation((url) =>
    Promise.resolve({ data: url.includes('analytics') ? data : {} }),
  )
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TimeRangeProvider>{page}</TimeRangeProvider>
    </MemoryRouter>,
  )
}

describe('values without data', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('Overview shows no zeros and no judgement for an offline fleet', async () => {
    const summary = {
      newest_sample_at: null,
      fleet: { enabled: 2, online: 0, offline: 2, disabled: 0 },
      miners: [1, 2].map((id) => ({ id, make: 'bitaxe', device_id: `m${id}`, name: `Miner ${id}`, is_active: true })),
    }
    api.get.mockImplementation((url) =>
      Promise.resolve({
        data: url === '/api/miners/summary/' ? summary : url === '/api/overview/analytics/' ? offlineOverview : {},
      }),
    )
    const { container } = render(
      <MemoryRouter>
        <TimeRangeProvider>
          <OverviewDashboard />
        </TimeRangeProvider>
      </MemoryRouter>,
    )

    await screen.findByText('0 of 2 online')
    await screen.findByText('Temperature and power')
    expect(screen.queryByText(/Excellent|Good|Mining\.\.\./)).toBeNull()
    expect(container.textContent).not.toMatch(/0\.0%|0\.0 ?°C|0\.00 GH\/W|0 W|0 GH\/s|0 kWh/)
  })

  it('Luck tab gives no odds without data', async () => {
    const { container } = renderPage(<AnalyticsDashboard />, offlineAnalytics, '/analytics?tab=luck')

    await screen.findByText(/No data yet/)
    expect(container.textContent).not.toMatch(/1\/0|1\/D|0\.0000|Extremely unlikely|N\/A/)
  })

  it('Energy tab gives no profit verdict without data', async () => {
    renderPage(<AnalyticsDashboard />, offlineAnalytics, '/analytics?tab=energy')

    await screen.findByText(/revenue and profit cannot be shown/)
    expect(screen.queryByText(/^(Loss|Profitable)$/)).toBeNull()
  })
})

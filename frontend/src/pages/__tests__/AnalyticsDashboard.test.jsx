import api from '@/lib/api'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AnalyticsDashboard from '../AnalyticsDashboard'

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(() => Promise.resolve({ data: {} })),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}))

const device = (name, make, id, hashrate, power) => ({
  device_name: name,
  device_type: make,
  make,
  device_id: id,
  is_active: true,
  last_seen_at: new Date().toISOString(),
  hashrate_ghs: hashrate,
  power_watts: power,
  temperature_c: 50,
  efficiency_j_per_th: 20,
  best_difficulty_formatted: '1M',
  uptime_hours: 5,
})

const analytics = {
  best_difficulty_prediction: { current_hashrate_ghs: 100, daily_best_shares: [] },
  energy_analysis: {
    current_power_watts: 100,
    devices: [device('Small', 'bitaxe', 'b1', 100, 20), device('Big', 'avalon', 'a1', 6000, 80)],
  },
  cost_analysis: {},
  device_comparison: {
    devices: [device('Small', 'bitaxe', 'b1', 100, 20), device('Big', 'nmaxe', 'a1', 6000, 80)],
  },
  historical_best_shares: { top_10: [] },
}

function renderPage(path = '/analytics') {
  api.get.mockResolvedValue({ data: analytics })
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TimeRangeProvider>
        <AnalyticsDashboard />
      </TimeRangeProvider>
    </MemoryRouter>,
  )
}

describe('AnalyticsDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('shows three tabs and writes odds as 1 in N', async () => {
    renderPage()
    await screen.findByRole('tab', { name: 'Luck' })
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Luck', 'Energy & cost', 'Compare devices'])
    expect(screen.getAllByText(/^1 in [\d,]+ per block$/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/×10\^/)).toBeNull()
  })

  it('opens the tab named in the URL and lists energy by share', async () => {
    renderPage('/analytics?tab=energy')
    const big = await screen.findByText('Big')
    const small = screen.getByText('Small')
    expect(big.compareDocumentPosition(small) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('80%')).toBeInTheDocument()
  })

  it('sorts the comparison table and links rows to the device', async () => {
    const user = userEvent.setup()
    renderPage('/analytics?tab=compare')
    const table = await screen.findByRole('table')
    const names = () => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)
    await waitFor(() => expect(names()[0]).toContain('Big'))

    await user.click(within(table).getByRole('button', { name: /^Hashrate/ }))
    expect(within(table).getByRole('columnheader', { name: /Hashrate/ })).toHaveAttribute('aria-sort', 'ascending')
    expect(names()[0]).toContain('Small')
    expect(within(table).getByRole('link', { name: 'Big' })).toHaveAttribute('href', '/devices/nmaxe/a1')
    expect(within(table).getAllByText('NMAxe').length).toBeGreaterThan(0)
  })
})

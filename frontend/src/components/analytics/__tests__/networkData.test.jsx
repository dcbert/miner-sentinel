import AssumptionsLine from '@/components/analytics/AssumptionsLine'
import EnergyCostTab from '@/components/analytics/EnergyCostTab'
import LuckTab from '@/components/analytics/LuckTab'
import { resolveAssumptions } from '@/components/analytics/assumptions'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/components/analytics/EnergyUsed', () => ({ default: () => null }))
const range = { hours: 24 }

const prediction = { current_hashrate_ghs: 9000, daily_best_shares: [] }
const live = {
  btc_price: 80000,
  network_hashrate_ehs: 900,
  updated_at: '2026-01-02T03:04:05Z',
  stale: false,
}

const renderLuck = (networkData) => {
  const assumptions = resolveAssumptions({ network_data: networkData })
  return render(
    <>
      <AssumptionsLine assumptions={assumptions} />
      <LuckTab prediction={prediction} topShares={[]} assumptions={assumptions} />
    </>,
  )
}

describe('solo odds with network data', () => {
  it('uses the live values even when revenue stats are off', () => {
    renderLuck(live)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('to find a block this year')
    expect(screen.getByText('1 in 100,000,000')).toBeInTheDocument()
    expect(screen.getByText(/network hashrate 900 EH\/s/)).toHaveTextContent(/Fetched .*2026/)
    expect(screen.getByText(/A block pays about \$250,000/)).toBeInTheDocument()
    expect(screen.queryByText(/Out of date/)).toBeNull()
  })

  it('marks old values', () => {
    renderLuck({ ...live, stale: true })
    expect(screen.getByText(/Out of date/)).toBeInTheDocument()
  })

  it('says so instead of guessing when nothing was fetched', () => {
    renderLuck({ btc_price: null, network_hashrate_ehs: null, updated_at: null, stale: false })
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Block odds are not known yet')
    expect(screen.getByText(/No network hashrate yet/)).toHaveTextContent('No BTC price yet')
    expect(screen.queryByText(/^1 in /)).toBeNull()
    expect(screen.queryByText(/100,000|750/)).toBeNull()
  })

  it('does not call missing revenue a loss', () => {
    render(
      <EnergyCostTab range={range}
        energy={{ devices: [] }}
        cost={{ settings: { show_revenue_stats: true }, profitability: { daily_profit: null } }}
      />,
    )
    expect(screen.getByText(/No live network data yet/)).toBeInTheDocument()
    expect(screen.queryByText('Loss')).toBeNull()
  })
})

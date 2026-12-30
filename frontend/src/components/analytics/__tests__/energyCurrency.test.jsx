import EnergyCostTab from '@/components/analytics/EnergyCostTab'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/components/analytics/EnergyUsed', () => ({ default: () => null }))
const range = { hours: 24 }

const cost = {
  settings: { energy_rate: 0.2, energy_currency: 'EUR', show_revenue_stats: true },
  energy_costs: { daily_cost: 1, monthly_cost: 30, yearly_cost: 365 },
  mining_revenue: { revenue_currency: 'USD', daily_revenue: 0.5, monthly_revenue: 15 },
  profitability: {
    daily_profit: null, monthly_profit: null, is_profitable: null, break_even_btc_price: null,
  },
}

describe('energy and cost with a non-USD energy currency', () => {
  it('shows cost in that currency, revenue in USD and no result', () => {
    render(<EnergyCostTab range={range} energy={{ devices: [], power_trend: [] }} cost={cost} />, { wrapper: MemoryRouter })

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Mining costs €1.00 a day in electricity')
    expect(screen.getByText(/Profit needs USD as the energy currency/)).toHaveTextContent('$0.50 a day')
    const table = screen.getByRole('table')
    expect(within(table).getByRole('row', { name: /^Cost/ })).toHaveTextContent('€30.00')
    expect(within(table).getByRole('row', { name: /^Revenue/ })).toHaveTextContent('$15.00')
    expect(within(table).queryByRole('row', { name: /^Result/ })).toBeNull()
  })
})

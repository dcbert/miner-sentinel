import EnergyCostTab from '@/components/analytics/EnergyCostTab'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/components/analytics/EnergyUsed', () => ({ default: () => null }))
const range = { hours: 24 }

const cost = (over = {}) => ({
  settings: { energy_rate: 0.12, energy_currency: 'USD', show_revenue_stats: true },
  network_data: { btc_price: 80000, network_hashrate_ehs: 900 },
  energy_consumption: { current_power_watts: 1868, daily_kwh: 44.83, monthly_kwh: 1345.03, yearly_kwh: 16364.56 },
  energy_costs: { daily_cost: 5.38, monthly_cost: 161.4, yearly_cost: 1963.75 },
  mining_revenue: {
    daily_revenue: 2.54, monthly_revenue: 76.2, yearly_revenue: 927.1,
    daily_btc: '0.0000317500', monthly_btc: '0.0009525000', yearly_btc: '0.0115887500',
  },
  profitability: {
    daily_profit: -2.84, monthly_profit: -85.2, yearly_profit: -1036.65,
    is_profitable: false, break_even_btc_price: 169448,
  },
  efficiency_metrics: { sats_per_kwh: 71 },
  ...over,
})

const show = (data) =>
  render(<EnergyCostTab range={range} energy={{ devices: [], power_trend: [] }} cost={data} />, { wrapper: MemoryRouter })

const row = (name) => within(screen.getByRole('table')).queryByRole('row', { name })
const headline = () => screen.getByRole('heading', { level: 2 })

describe('energy tab', () => {
  it('leads with the loss and lists day, month and year', () => {
    show(cost())
    expect(headline()).toHaveTextContent('Mining costs $2.84 a day more than it earns')
    expect(row(/^Energy \(kWh\)/)).toHaveTextContent('44.81,34516,365')
    expect(row(/^Cost/)).toHaveTextContent('$5.38$161.40$1,963.75')
    expect(row(/^Result/)).toHaveTextContent('-$2.84-$85.20-$1,036.65')
    expect(row(/^BTC mined \(sats\)/)).toHaveTextContent('3,175')
    expect(screen.getByText(/Break-even BTC price/)).toHaveTextContent('$169,448')
  })

  it('leads with the profit', () => {
    show(cost({ profitability: { daily_profit: 1.2 } }))
    expect(headline()).toHaveTextContent('Mining earns $1.20 a day more than it costs')
  })

  it('hides every revenue value when revenue is off', () => {
    show(cost({ settings: { energy_rate: 0.12, energy_currency: 'USD', show_revenue_stats: false } }))
    expect(headline()).toHaveTextContent('Mining costs $5.38 a day in electricity')
    expect(row(/^Revenue|^Result|^BTC/)).toBeNull()
    expect(screen.queryByText(/Break-even|sats|revenue/i)).toBeNull()
  })

  it('points to the settings when the price is 0', () => {
    show(cost({ settings: { energy_rate: 0, energy_currency: 'USD', show_revenue_stats: false } }))
    expect(screen.getByRole('link', { name: 'Set the price' })).toHaveAttribute('href', '/settings?tab=data')
  })
})

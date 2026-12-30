import MetricInfo from '@/components/metrics/MetricInfo'
import { bestShareDisplay } from '@/lib/metrics'
import { formatEfficiency } from '@/lib/formatters'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('MetricInfo', () => {
  it('shows the definition and formula on tap', () => {
    render(<MetricInfo metric="efficiency" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'How Efficiency is calculated' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('power (W) / hashrate (TH/s)')
    expect(dialog).toHaveTextContent('J/TH')
  })
})

describe('bestShareDisplay', () => {
  it('leads with the miner value and names the pool value', () => {
    const view = bestShareDisplay({ device: { difficulty: 4.29e9 }, pool: { difficulty: 7e9 } })
    expect(view).toEqual({ value: '4.29 G', source: 'Miners · pool: 7.00 G' })
  })

  it('falls back to the pool and says so', () => {
    expect(bestShareDisplay({ device: null, pool: { difficulty: 7e9 } })).toEqual({
      value: '7.00 G',
      source: 'Pool reported',
    })
  })

  it('has no value without data', () => {
    expect(bestShareDisplay(undefined)).toEqual({ value: '—', source: 'No shares yet' })
  })
})

describe('formatEfficiency', () => {
  it('is J/TH and treats zero as no reading', () => {
    expect(formatEfficiency(16.543)).toBe('16.5 J/TH')
    expect(formatEfficiency(0)).toBe('—')
    expect(formatEfficiency(null)).toBe('—')
  })
})

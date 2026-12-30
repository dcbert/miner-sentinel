import CompareTab from '@/components/analytics/CompareTab'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

const miner = (name, hashrate, efficiency, extra = {}) => ({
  device_name: name,
  make: 'bitaxe',
  device_id: name,
  is_active: true,
  last_seen_at: new Date().toISOString(),
  hashrate_ghs: hashrate,
  efficiency_j_per_th: efficiency,
  ...extra,
})

const miners = [
  miner('Off', 9000, 5, { is_active: false }),
  miner('Down', 8000, 6, { error_message: 'No answer' }),
  miner('Small', 100, 15),
  miner('Big', 6000, 20),
]

function Query() {
  return <output>{useLocation().search}</output>
}

const show = (path = '/analytics?tab=compare') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <CompareTab devices={miners} />
      <Query />
    </MemoryRouter>,
  )

const names = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getByRole('link').textContent)

describe('compare miners', () => {
  it('keeps offline and disabled miners last in both directions', async () => {
    show()
    expect(names()).toEqual(['Big', 'Small', 'Down', 'Off'])
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Hashrate' }))
    expect(names()).toEqual(['Small', 'Big', 'Down', 'Off'])
    expect(screen.getByRole('status')).toHaveTextContent('?tab=compare&sort=hashrate&dir=asc')
  })

  it('reads the sort from the URL', () => {
    show('/analytics?tab=compare&sort=efficiency&dir=asc')
    expect(names()).toEqual(['Small', 'Big', 'Down', 'Off'])
  })

  it('marks the best value among online miners in words', () => {
    show()
    const [, big, small, down] = within(screen.getByRole('table')).getAllByRole('row')
    expect(big).toHaveTextContent('6.00 TH/s (best)')
    expect(small).toHaveTextContent('15.0 J/TH (best)')
    expect(down).not.toHaveTextContent('(best)')
    expect(down).toHaveTextContent('Last known values')
  })
})

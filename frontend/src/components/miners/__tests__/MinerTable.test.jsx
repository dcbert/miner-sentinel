import { collectorProblem } from '@/components/feedback/CollectorBanner'
import MinerTable, { sortByProblem } from '@/components/miners/MinerTable'
import { temperatureTone } from '@/lib/temperature'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const now = () => new Date().toISOString()
const miner = (id, extra) => ({
  id,
  make: 'bitaxe',
  device_id: `m${id}`,
  name: `Miner ${id}`,
  is_active: true,
  last_seen_at: now(),
  hashrate_ghs: 1000,
  expected_hashrate_ghs: 1250,
  temperature_c: 60,
  power_watts: 20,
  sparkline: [],
  ...extra,
})
const OFFLINE = { last_seen_at: new Date(Date.now() - 3 * 3600e3).toISOString(), error_message: 'No answer', hashrate_ghs: 4321 }

it('orders offline, too hot, normal by hashrate, then disabled', () => {
  const rows = [miner(1), miner(2, { hashrate_ghs: 5000 }), miner(3, { is_active: false }), miner(4, { temperature_c: 81 }), miner(5, OFFLINE)]
  expect(sortByProblem(rows, 80).map((m) => m.id)).toEqual([5, 4, 2, 1, 3])
})

it('shows no live numbers for an offline miner', () => {
  render(
    <MemoryRouter>
      <MinerTable miners={[miner(1), miner(5, OFFLINE)]} temperatureLimit={80} />
    </MemoryRouter>,
  )
  expect(screen.getAllByText('-20%')).toHaveLength(1)
  expect(screen.getAllByText('Offline 3h').length).toBeGreaterThan(0)
  expect(screen.queryByText(/4\.32 TH/)).toBeNull()
  expect(screen.getAllByRole('link', { name: 'Miner 5' })[0]).toHaveAttribute('href', '/devices/bitaxe/m5')
})

it('uses the alert limit for the temperature colour', () => {
  expect([69, 70, 79.9, 80, null].map((t) => temperatureTone(t, 80))).toEqual([null, 'warning', 'warning', 'critical', null])
})

it('reports a stopped collector and old readings', () => {
  const at = (min) => new Date(Date.now() - min * 60000).toISOString()
  expect(collectorProblem({ reachable: false, newestSampleAt: at(0) })).toBe('down')
  expect(collectorProblem({ reachable: true, newestSampleAt: at(7), pollingMinutes: 2 })).toBe('late')
  expect(collectorProblem({ reachable: true, newestSampleAt: at(5), pollingMinutes: 2 })).toBeNull()
})

import api from '@/lib/api'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EnergyUsed from '../EnergyUsed'
import PerformanceTab from '../PerformanceTab'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))

const range = { mode: 'preset', key: '24h', label: 'Last 24 hours', hours: 24, days: 1, from: new Date(), to: new Date() }
const cell = (reached, offline = 0, slow = 0) => ({ reached_percent: reached, offline_percent: offline, slow_percent: slow })
const miner = (name, extra) => ({
  make: 'bitaxe', device_id: name, name, normal_source: 'reported', normal_ghs: 1000, average_ghs: 900, lost_ghs: 0,
  ...cell(100), cells: [cell(100), cell(100)], ...extra,
})
const performance = {
  cell_unit: 'hour',
  cells: ['2026-03-01T10:00:00Z', '2026-03-01T11:00:00Z'],
  to: '2026-03-01T12:00:00Z',
  fleet: cell(94, 4, 2),
  miners: [
    miner('Attic', { ...cell(75, 25), cells: [cell(100), cell(50, 50)] }),
    miner('Nano', { make: 'avalon', normal_source: 'usual' }),
    miner('New', { normal_source: null, normal_ghs: null, ...cell(null, null, null), cells: [null, null] }),
  ],
  pool: { enough_data: true, hours: 24, miners_ghs: 1000, pool_ghs: 960, difference_percent: -4, miners_not_counted: 0 },
}
const side = (hashrate, power, temp) => ({
  hours: 100, hashrate_ghs: hashrate, power_watts: power, efficiency_j_per_th: power, temperature_c: temp, rejected_percent: null,
})
const change = (n, extra) => ({
  make: 'bitaxe', device_id: 'Attic', name: 'Attic', at: `2026-03-0${n}T10:00:00Z`, measuring: false,
  items: [{ kind: 'frequency', from: 525, to: 575 }], before: side(1000, 20, 60), after: side(1100, 25, 66), ...extra,
})
const setting = (mhz, hashrate, efficiency, current) => ({
  frequency_mhz: mhz, core_voltage_mv: 1150, hours: 60, hashrate_ghs: hashrate, efficiency_j_per_th: efficiency,
  temperature_c: 60, power_watts: 20, is_current: current,
})

function show(answers = {}) {
  const data = { performance, changes: { changes: [] }, settings: { miners: [] }, ...answers }
  api.get.mockImplementation((url) => {
    const answer = data[url.split('/')[3]]
    return answer ? Promise.resolve({ data: answer }) : Promise.reject(new Error('down'))
  })
  return render(<MemoryRouter><PerformanceTab range={range} refreshKey={1} /></MemoryRouter>)
}

beforeEach(() => vi.clearAllMocks())

describe('PerformanceTab', () => {
  it('says how much was lost, why and by which miner', async () => {
    show()
    expect(await screen.findByRole('heading', { name: '1 of 3 miners ran below their normal hashrate' })).toBeInTheDocument()
    expect(screen.getByText(/2 miners together reached 94% of their normal hashrate\. 1 miner has too few readings/)).toBeInTheDocument()
    const attic = screen.getByRole('link', { name: 'Attic' }).closest('li')
    expect(within(attic).getByText('Lost: 25% offline')).toBeInTheDocument()
    await userEvent.click(within(attic).getByRole('button', { name: /^Details of Attic\. Lowest: .*50% of normal, 50% lost offline$/ }))
    const dialog = within(await screen.findByRole('dialog', { name: /^Attic/ }))
    expect(dialog.getByText(/^Since Mar 1/)).toBeInTheDocument()
    expect(dialog.getByText('Offline, 50% lost')).toBeInTheDocument()
    const time = dialog.getByRole('slider', { name: 'Time' })
    expect(time.getAttribute('aria-valuetext')).toMatch(/50% of normal, 50% lost offline$/)
    time.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(time.getAttribute('aria-valuetext')).toMatch(/: 100% of normal$/)
    expect(dialog.getByRole('link', { name: 'Open miner page' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByText(/^Nano: compared with its own usual hashrate/)).toBeInTheDocument()
    expect(screen.getByText('Not enough readings')).toBeInTheDocument()
    expect(screen.getByText('The pool sees 4.0% less than your miners report.')).toBeInTheDocument()
  })

  it('does not call a small loss normal', async () => {
    show({ performance: { ...performance, miners: [miner('A', cell(97, 3)), miner('B')] } })
    expect(await screen.findByRole('heading', { name: 'No miner lost more than 5% of its hashrate' })).toBeInTheDocument()
  })

  it('does not call the miners normal when one could not be judged', async () => {
    show({ performance: { ...performance, history_days: 30, miners: performance.miners.slice(1) } })
    expect(await screen.findByRole('heading', { name: '1 of 2 miners ran at their normal hashrate' })).toBeInTheDocument()
    expect(screen.getByText(/Only the last 30 days have readings/)).toBeInTheDocument()
  })

  it('sends the range and the time zone', async () => {
    show()
    await screen.findByText(/below their normal hashrate/)
    const [, { params }] = api.get.mock.calls.find(([url]) => url.includes('performance'))
    expect(params).toMatchObject({ hours: 24 })
    expect(params.tz).toBeTruthy()
  })

  it('shows the effect of a change', async () => {
    show({ changes: { changes: [change(2), change(1, { after: null, measuring: true })] } })
    expect(await screen.findAllByText('Frequency 525 → 575 MHz')).toHaveLength(2)
    expect(screen.getByText('+10%')).toBeInTheDocument()
    expect(screen.getByText('25% worse')).toBeInTheDocument()
    expect(screen.getByText('+6.0 °C')).toBeInTheDocument()
    expect(screen.getByText('Not reported')).toBeInTheDocument()
    expect(screen.getByText(/Still measuring/)).toBeInTheDocument()
  })

  it('shows four changes and the rest on request', async () => {
    show({ changes: { changes: [1, 2, 3, 4, 5, 6].map((n) => change(n)) } })
    await userEvent.click(await screen.findByRole('button', { name: 'Show all 6' }))
    expect(screen.getAllByText('Frequency 525 → 575 MHz')).toHaveLength(6)
  })

  it('marks the best and the current setting', async () => {
    show({ settings: { miners: [{ make: 'bitaxe', device_id: 'a', name: 'Garage', settings: [setting(500, 1000, 15, false), setting(600, 1200, 20, true)] }] } })
    const table = await screen.findByRole('table', { name: 'Settings of Garage' })
    const [, first, second] = within(table).getAllByRole('row')
    expect(within(first).getByText('Most efficient')).toBeInTheDocument()
    expect(within(second).getByText('In use')).toBeInTheDocument()
    expect(within(second).getByText('Fastest')).toBeInTheDocument()
  })

  it('keeps the other parts when one cannot be loaded', async () => {
    show({ changes: null })
    expect(await screen.findByText('Could not load the changes')).toBeInTheDocument()
    expect(await screen.findByText(/below their normal hashrate/)).toBeInTheDocument()
  })
})

describe('EnergyUsed', () => {
  it('compares the measured energy with the period before and shows the second price', async () => {
    api.get.mockResolvedValue({
      data: {
        currency: 'EUR', measured_percent: 80, without_power: ['Nerd'], used: { kwh: 44, cost: 8 }, previous: { kwh: 40, cost: 7 },
        second_rate: { kwh: 14, cost: 1.4, rate: 0.1, start: '23:00', end: '07:00' },
        miners: [{ make: 'bitaxe', device_id: 'a', name: 'Garage', kwh: 44, cost: 8, previous_kwh: 40 }],
      },
    })
    render(<MemoryRouter><EnergyUsed range={range} refreshKey={1} /></MemoryRouter>)
    expect(await screen.findByText('10% more than the period before')).toBeInTheDocument()
    expect(screen.getByText('Before: €7.00')).toBeInTheDocument()
    expect(screen.getByText('At the second price (23:00 to 07:00)')).toBeInTheDocument()
    expect(screen.getByText('Not included, because it reports no power: Nerd.')).toBeInTheDocument()
    expect(screen.getByText(/readings for 80% of this time/)).toBeInTheDocument()
  })
})

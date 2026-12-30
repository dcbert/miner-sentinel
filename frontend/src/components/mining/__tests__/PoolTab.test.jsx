import api from '@/lib/api'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PoolTab from '../PoolTab'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))

const charts = []
vi.mock('@/components/charts/MetricChart', () => ({
  default: (props) => {
    charts.push(props)
    return null
  },
}))

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()

const latest = (extra) => ({
  pool_type: 'ckpool',
  pool_address: 'example-address-0000000000001',
  recorded_at: ago(1),
  hashrate_1m_ghs: 107000,
  workers: 6,
  shares: 1200000,
  bestever: 812e9,
  lastshare: Math.floor(Date.now() / 1000) - 120,
  ...extra,
})

const miner = (name, extra) => ({
  id: name,
  make: 'bitaxe',
  device_id: name,
  name,
  primary_pool_url: 'solo.ckpool.org:3333',
  stratum_host: 'solo.ckpool.org',
  using_fallback: false,
  matches_selected_pool_type: true,
  ...extra,
})

const compare = (pool, devices = []) => ({
  selected_pool: {
    pool_type: 'ckpool',
    configured_address: 'example-address-0000000000001',
    latest: latest(),
    ...pool,
  },
  devices,
})

const sample = (minutes, hashrate) => ({
  recorded_at: ago(minutes),
  hashrate_1m_ghs: hashrate,
  hashrate_1d_ghs: 100000,
  workers: 6,
  shares: 1000 - minutes,
  bestshare: 5,
})

function renderTab({ pool = compare(), trend = [sample(1, 2), sample(3, 1)], statistics = { total_shares: 50 } } = {}) {
  api.get.mockImplementation((url) => {
    const data = url.includes('stratum-compare') ? pool : url.includes('statistics') ? statistics : trend
    return data === null ? Promise.reject(new Error('down')) : Promise.resolve({ data })
  })
  return render(
    <MemoryRouter>
      <TimeRangeProvider>
        <PoolTab />
      </TimeRangeProvider>
    </MemoryRouter>,
  )
}

describe('PoolTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    charts.length = 0
  })

  it('shows the pool in use with a short address and each total once', async () => {
    renderTab()
    await screen.findByRole('heading', { name: 'CKPool' })
    expect(screen.getByText('example-…000001')).toBeInTheDocument()
    expect(screen.getAllByText('812 G')).toHaveLength(1)
    expect(screen.getAllByText('1,200,000')).toHaveLength(1)
    expect(screen.getByText('+50 · last 24 hours')).toBeInTheDocument()
    expect(screen.queryByText(/data points/i)).not.toBeInTheDocument()
  })

  it('lists miners that do not match first, with the reason', async () => {
    renderTab({
      pool: compare({}, [
        miner('Alpha'),
        miner('Zulu', { stratum_host: 'public-pool.io', matches_selected_pool_type: false }),
      ]),
    })
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('Zulu')
    expect(rows[1]).toHaveTextContent('Its primary pool public-pool.io is not CKPool.')
    expect(rows[2]).toHaveTextContent('Alpha')
  })

  it('keeps samples closed and leaves out columns with one value', async () => {
    renderTab()
    await userEvent.click(await screen.findByRole('button', { name: 'Show samples' }))
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(headers).toEqual(['Time', '1 m hashrate', 'Shares'])
  })

  it('leaves gaps in the chart for missing values', async () => {
    renderTab({ trend: [{ recorded_at: ago(1), hashrate_1m_ghs: null }] })
    await screen.findByRole('heading', { name: 'CKPool' })
    expect(charts.at(-1).data[0]).toMatchObject({ hashrate_1m_ghs: null, hashrate_1d_ghs: null })
  })

  it('links to the pool settings when no pool is set up', async () => {
    renderTab({ pool: compare({ configured_address: '', latest: null }), trend: [] })
    expect(await screen.findByRole('button', { name: 'Open pool settings' })).toBeInTheDocument()
  })

  it('says when the pool data is old', async () => {
    renderTab({ pool: compare({ latest: latest({ recorded_at: ago(200) }) }) })
    expect(await screen.findByText('Old data')).toBeInTheDocument()
  })

  it('offers a retry when the first request fails', async () => {
    renderTab({ pool: null })
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it.each([
    ['its type and address', 'example-address-0000000000001', 'example-address-0000000000001'],
    ['its type only, without an address', '', undefined],
  ])('asks for the history of the pool in use by %s', async (_, configured_address, pool_address) => {
    renderTab({ pool: compare({ configured_address }) })
    await screen.findByRole('heading', { name: 'CKPool' })
    for (const path of ['/api/pool/hashrate_trend/', '/api/pool/statistics/']) {
      const [, { params }] = api.get.mock.calls.find(([url]) => url === path)
      expect(params.pool_type).toBe('ckpool')
      expect(params.pool_address).toBe(pool_address)
    }
  })

  it('shows an error instead of an empty chart when the history fails', async () => {
    renderTab({ trend: null })
    expect(await screen.findByText('Unable to load the pool history')).toBeInTheDocument()
  })
})

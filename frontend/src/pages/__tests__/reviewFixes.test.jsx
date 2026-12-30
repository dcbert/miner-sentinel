import LuckTab from '@/components/analytics/LuckTab'
import AlertStep from '@/components/setup/AlertStep'
import FindMinersStep from '@/components/setup/FindMinersStep'
import PoolStep from '@/components/setup/PoolStep'
import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { deviceDetailPath } from '@/lib/devices'
import { TimeRangeProvider, useTimeRange } from '@/lib/TimeRangeContext'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ActivityPage from '../ActivityPage'
import AnalyticsDashboard from '../AnalyticsDashboard'
import AvalonDeviceDetails from '../AvalonDeviceDetails'
import BitAxeDeviceDetails from '../BitAxeDeviceDetails'
import OverviewDashboard from '../OverviewDashboard'
import DataRouter from '../../test/DataRouter'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}))

const charts = vi.hoisted(() => [])
vi.mock('@/components/charts/MetricChart', () => ({
  default: (props) => {
    charts.push(props)
    return null
  },
}))

const ok = (data) => Promise.resolve({ data })
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('failed'), status ? { response: { status, data } } : {}))

function routes(table) {
  api.get.mockImplementation((url, config) => {
    const key = Object.keys(table).find((k) => url === k)
    if (!key) return ok(null)
    const value = table[key]
    return typeof value === 'function' ? value(config) : ok(value)
  })
}

let setRange
function RangeControl() {
  setRange = useTimeRange().setPreset
  return null
}

function renderAt(ui, path = '/') {
  return render(
    <ThemeProvider>
      <DataRouter initialEntries={[path]}>
        <TimeRangeProvider>
          <RangeControl />
          {ui}
        </TimeRangeProvider>
      </DataRouter>
    </ThemeProvider>,
  )
}

const seenNow = new Date().toISOString()
const miner = { id: 1, device_id: 'a', device_name: 'Miner-A', make: 'bitaxe', is_active: true, last_seen_at: seenNow }

const overview = {
  overview: { enabled_devices: 1, online_devices: 1, total_devices: 1, offline_devices: 0 },
  mining: {},
  hardware: {},
  pool: {},
  trends: {},
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  charts.length = 0
  api.post.mockImplementation(() => ok({}))
})

describe('stopped collector', () => {
  const unreachable = { reachable: false, status: 'unreachable' }

  it.each([
    ['a 503 body', () => fail(503, unreachable)],
    ['no response', () => fail()],
  ])('Overview does not claim all is normal with %s', async (_, status) => {
    routes({ '/api/overview/analytics/': overview, '/api/settings/collector/status/': status })
    renderAt(<OverviewDashboard />)

    expect(await screen.findByText('The data collector is not responding.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing needs attention.')).not.toBeInTheDocument()
  })

  it('Settings shows Unreachable from the error body', async () => {
    routes({
      '/api/devices/': { results: [] },
      '/api/settings/collector/status/': () => fail(502, unreachable),
    })
    renderAt(<SettingsPage />, '/settings?tab=data')
    expect(await screen.findByText('Unreachable')).toBeInTheDocument()
  })

  it('Settings drops the old Healthy badge after a manual poll', async () => {
    let down = false
    routes({
      '/api/devices/': { results: [] },
      '/api/settings/collector/status/': () => (down ? fail() : ok({ reachable: true, status: 'healthy' })),
    })
    api.post.mockImplementation(() => fail())
    renderAt(<SettingsPage />, '/settings?tab=data')
    expect(await screen.findByText('Healthy')).toBeInTheDocument()

    down = true
    await userEvent.click(screen.getByRole('button', { name: 'Read miners now' }))
    expect(await screen.findByText('Unreachable')).toBeInTheDocument()
    expect(screen.queryByText('Healthy')).not.toBeInTheDocument()
  })
})

describe('outdated answers', () => {
  const slowFirst = () => {
    let release
    let calls = 0
    return {
      handler: (old, fresh) => () => {
        calls += 1
        return calls === 1 ? new Promise((resolve) => (release = () => resolve({ data: old }))) : ok(fresh)
      },
      release: () => act(async () => release()),
    }
  }

  it('Overview', async () => {
    const slow = slowFirst()
    const data = (peak) => ({ mining: { period: { fleet_peak_hashrate_ghs: peak } } })
    routes({ '/api/overview/analytics/': slow.handler(data(900), data(300)) })
    renderAt(<OverviewDashboard />)
    act(() => setRange('7d'))
    await screen.findByText('300 GH/s')
    await slow.release()
    expect(screen.getByText('300 GH/s')).toBeInTheDocument()
  })

  it('device page', async () => {
    const slow = slowFirst()
    const data = (name) => ({ device: { ...miner, device_name: name } })
    routes({ '/api/devices/bitaxe/a/details/': slow.handler(data('Old-miner'), data('New-miner')) })
    renderAt(
      <Routes>
        <Route path="/devices/:make/:deviceId" element={<BitAxeDeviceDetails />} />
      </Routes>,
      '/devices/bitaxe/a',
    )
    act(() => setRange('7d'))
    await screen.findAllByText('New-miner')
    await slow.release()
    expect(screen.queryByText('Old-miner')).not.toBeInTheDocument()
  })

  it('Analytics', async () => {
    const slow = slowFirst()
    const data = (watts) => ({
      best_difficulty_prediction: {},
      cost_analysis: { network_data: {} },
      device_comparison: { devices: [{ device_name: watts, make: 'bitaxe', device_id: 'a' }] },
    })
    routes({ '/api/analytics/detailed/': slow.handler(data('Old-miner'), data('New-miner')) })
    renderAt(<AnalyticsDashboard />, '/?tab=compare')
    act(() => setRange('7d'))
    await screen.findAllByText('New-miner')
    await slow.release()
    expect(screen.queryByText('Old-miner')).not.toBeInTheDocument()
  })
})

describe('Analytics network data', () => {
  const page = (network_data) => ({ best_difficulty_prediction: {}, cost_analysis: { network_data } })
  const fresh = { btc_price: 1, network_hashrate_ehs: 1, updated_at: new Date().toISOString(), stale: false }
  const detailed = () => api.get.mock.calls.filter(([url]) => url === '/api/analytics/detailed/')

  it('does not call the external refresh while the cached values are recent', async () => {
    routes({ '/api/analytics/detailed/': page(fresh) })
    renderAt(<AnalyticsDashboard />)
    await screen.findByRole('tab', { name: 'Luck' })
    expect(detailed()).toHaveLength(1)
    expect(api.post).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', { btc_price: null, network_hashrate_ehs: null, updated_at: null }],
    ['stale', { ...fresh, stale: true }],
    ['older than 10 minutes', { ...fresh, updated_at: new Date(Date.now() - 11 * 60000).toISOString() }],
  ])('refreshes %s values and fetches once more', async (_, network) => {
    routes({ '/api/analytics/detailed/': page(network) })
    renderAt(<AnalyticsDashboard />)
    await waitFor(() => expect(detailed()).toHaveLength(2))
    await act(async () => {})
    expect(detailed()).toHaveLength(2)
    expect(api.post).toHaveBeenCalledTimes(1)
  })
})

describe('device charts', () => {
  it('leaves gaps for missing values', async () => {
    const row = { recorded_at: seenNow }
    routes({
      '/api/devices/bitaxe/a/details/': {
        device: miner,
        hashrate_trend_24h: [row],
        temperature_trend_24h: [row],
      },
    })
    renderAt(
      <Routes>
        <Route path="/devices/:make/:deviceId" element={<BitAxeDeviceDetails />} />
      </Routes>,
      '/devices/bitaxe/a',
    )
    await waitFor(() => expect(charts.length).toBeGreaterThan(1))
    expect(charts.find((c) => 'hashrate' in c.data[0]).data[0].hashrate).toBeNull()
    expect(charts.find((c) => 'temperature' in c.data[0]).data[0]).toMatchObject({
      temperature: null,
      power: null,
      fan_speed: null,
    })
  })
})

describe('device IDs with special characters', () => {
  const id = 'rig %1/x'
  const details = '/api/devices/bitaxe/rig%20%251%2Fx/details/'

  it('opens the device page and calls the API with an encoded ID', async () => {
    routes({ [details]: { device: { ...miner, device_id: id, device_name: 'Odd-miner' } } })
    renderAt(
      <Routes>
        <Route path="/devices/:make/:deviceId" element={<BitAxeDeviceDetails />} />
      </Routes>,
      deviceDetailPath('bitaxe', id),
    )
    expect((await screen.findAllByText('Odd-miner')).length).toBeGreaterThan(0)
  })

  it('keeps the ID through a legacy link', async () => {
    renderAt(
      <Routes>
        <Route path="/avalon/device/:deviceId" element={<AvalonDeviceDetails />} />
        <Route path="/devices/:make/:deviceId" element={<BitAxeDeviceDetails />} />
      </Routes>,
      `/avalon/device/${encodeURIComponent(id)}`,
    )
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('/api/devices/avalon/rig%20%251%2Fx/details/', expect.anything()),
    )
  })
})

describe('adding a miner with a non-Latin name', () => {
  it('uses the IP address as ID in the setup guide', async () => {
    api.post.mockImplementation((url) => ok(url.includes('test-connection') ? { ok: true, make: 'bitaxe' } : {}))
    renderAt(<FindMinersStep devices={[]} onAdded={vi.fn()} onNext={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('IP address'), '192.168.1.50')
    await userEvent.type(screen.getByLabelText('Name (optional)'), '客厅')
    await userEvent.click(screen.getByRole('button', { name: 'Add miner' }))
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/devices/', expect.objectContaining({ device_id: '192-168-1-50' })),
    )
  })

  it('uses the IP address as ID in the Add miner dialog', async () => {
    routes({ '/api/devices/': { results: [] } })
    api.post.mockImplementation((url) => ok(url.includes('test-connection') ? { ok: true, make: 'bitaxe' } : {}))
    renderAt(<SettingsPage />, '/settings?tab=devices')
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add miner' }))[0])
    await userEvent.type(screen.getByLabelText('Name'), '客厅')
    await userEvent.type(screen.getByLabelText(/IP address/i, { selector: '#ip_address' }), '192.168.1.50')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add miner' }))
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/devices/', expect.objectContaining({ device_id: '192-168-1-50' })),
    )
  })
})

describe('setup guide field errors', () => {
  it('shows them on the alert step', async () => {
    api.post.mockImplementation(() => fail(400, { errors: { ntfy_url: ['Enter a valid URL.'] } }))
    renderAt(<AlertStep onNext={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Channel'), 'ntfy')
    await userEvent.type(screen.getByLabelText('Topic URL'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText('Topic URL: Enter a valid URL.')).toBeInTheDocument()
  })

  it('shows them on the pool step', async () => {
    api.post.mockImplementation(() => fail(400, { errors: { ckpool_url: ['Enter a valid URL.'] } }))
    renderAt(<PoolStep onNext={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Your Bitcoin address'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText('Pool server URL: Enter a valid URL.')).toBeInTheDocument()
  })
})

describe('block found', () => {
  it('is not listed as a problem in Activity', async () => {
    routes({
      '/api/activity/': {
        results: [{ id: 1, event_type: 'block_found', severity: 'critical', is_open: true, message: 'Block!' }],
        open_count: 0,
      },
    })
    renderAt(<ActivityPage />)
    expect(await screen.findByText('Nothing needs attention')).toBeInTheDocument()
  })
})

describe('Luck odds text', () => {
  it('counts 4.3 billion hashes per difficulty', () => {
    renderAt(
      <LuckTab
        prediction={{ all_time_best_difficulty: 1000, current_hashrate_ghs: 1 }}
        topShares={[]}
        assumptions={{ networkHashrateEhs: null, btcPrice: null, blockRewardBtc: 3.125 }}
      />,
    )
    expect(screen.getByText(/How it works/)).toHaveTextContent('× 4.3 billion')
  })
})

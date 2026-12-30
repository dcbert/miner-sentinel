import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BitAxeDeviceDetails from '../BitAxeDeviceDetails'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@/components/charts/MetricChart', () => ({ default: () => null }))
vi.mock('@/components/devices/DeviceControls', () => ({ default: () => <p>controls panel</p> }))

const now = () => new Date().toISOString()

function payload(device = {}, extra = {}) {
  return {
    device: {
      device_id: 'a',
      device_name: 'Miner-A',
      make: 'bitaxe',
      protocol: 'http_axeos',
      ip_address: '192.0.2.10',
      is_active: true,
      last_seen_at: now(),
      ...device,
    },
    latest_mining: { recorded_at: now(), hashrate_ghs: 1100, shares_accepted: 99, shares_rejected: 1, best_difficulty: 5000 },
    latest_hardware: { temperature_c: 72, power_watts: 18, efficiency_j_per_th: 16, fan_speed_rpm: 3600, frequency_mhz: 525 },
    latest_system: { expected_hashrate: 1000, asic_model: 'BM1370', version: 'v2.9.0', stratum_url: 'pool.example', stratum_port: 3333 },
    hashrate_trend_24h: [],
    temperature_trend_24h: [],
    ...extra,
  }
}

let details
let firmware
let limit

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  details = () => Promise.resolve({ data: payload() })
  firmware = []
  limit = 80
  api.get.mockImplementation((url) => {
    if (url.endsWith('/details/')) return details()
    if (url === '/api/firmware/') return Promise.resolve({ data: { devices: firmware } })
    if (url === '/api/miners/summary/') return Promise.resolve({ data: { temperature_limit_c: limit, fleet: { enabled: 1 } } })
    if (url === '/api/settings/collector/status/') return Promise.resolve({ data: { reachable: true } })
    return Promise.resolve({ data: {} })
  })
})

let location
function Location() {
  location = useLocation()
  return null
}

const renderPage = (search = '') =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/devices/bitaxe/a${search}`]}>
        <TimeRangeProvider>
          <Routes>
            <Route path="/devices/:make/:deviceId" element={<BitAxeDeviceDetails />} />
          </Routes>
          <Location />
        </TimeRangeProvider>
      </MemoryRouter>
    </ThemeProvider>,
  )

const selectedTab = () => screen.getByRole('tab', { selected: true }).textContent

describe('device page', () => {
  it('shows the key numbers once, with the percent of expected', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Miner-A' })).toBeInTheDocument()
    expect(screen.getByText('1.10 TH/s')).toBeInTheDocument()
    expect(screen.getByText(/110\.0% of expected/)).toBeInTheDocument()
    expect(screen.getAllByText('5.00 K')).toHaveLength(1)
  })

  it.each([
    [90, ''],
    [80, 'text-status-warning-fg'],
    [70, 'text-status-critical-fg'],
  ])('colours the temperature from the alert limit %i', async (value, expected) => {
    limit = value
    renderPage()
    const temperature = await screen.findByText('72 °C')
    await waitFor(() => expect(temperature.className.match(/text-status-\S+/)?.[0] || '').toBe(expected))
  })

  it.each(['hardware', 'network', 'system', 'details'])('opens Details for ?tab=%s', async (tab) => {
    renderPage(`?tab=${tab}`)
    expect(await screen.findByText('BM1370')).toBeInTheDocument()
    expect(selectedTab()).toBe('Details')
  })

  it('keeps the chosen tab in the address', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Controls' }))
    expect(screen.getByText('controls panel')).toBeInTheDocument()
    expect(location.search).toBe('?tab=controls')
  })

  it('leaves out rows and groups without data', async () => {
    renderPage('?tab=details')
    expect(await screen.findByRole('heading', { name: 'Chip' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Cooling' })).not.toBeInTheDocument()
    expect(screen.queryByText('MAC address')).not.toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel')).queryByText('—')).not.toBeInTheDocument()
  })

  it('marks a firmware update and links its release notes', async () => {
    firmware = [{ make: 'bitaxe', device_id: 'a', installed_version: 'v2.9.0', latest_version: 'v2.10.0', state: 'update_available', release_url: 'https://example.com/r' }]
    renderPage('?tab=details')
    expect(await screen.findByText('v2.10.0 available')).toBeInTheDocument()
    expect(screen.getByText('Update')).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: 'Release notes', hidden: true })
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/r', 'https://example.com/r'])
  })

  it('says nothing about an update check without a result', async () => {
    firmware = [{ make: 'bitaxe', device_id: 'a', installed_version: 'v2.9.0', state: 'pending' }]
    renderPage('?tab=details')
    await screen.findByText('BM1370')
    expect(screen.queryByText('Update check')).not.toBeInTheDocument()
    expect(screen.queryByText('Update')).not.toBeInTheDocument()
  })

  it('shows why an offline miner is offline and calls the values last known', async () => {
    details = () => Promise.resolve({ data: payload({ error_message: 'No answer' }) })
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No answer')
    expect(within(alert).getByRole('button', { name: 'Check again' })).toBeInTheDocument()
    expect(screen.getByText('Last known values')).toBeInTheDocument()
    expect(screen.getByText('1.10 TH/s')).toHaveClass('text-muted-foreground')
  })

  it('shows one calm line for a disabled miner', async () => {
    details = () => Promise.resolve({ data: payload({ is_active: false }) })
    renderPage()
    expect(await screen.findByText(/This miner is disabled/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the page when a refresh fails', async () => {
    renderPage()
    await screen.findByText('1.10 TH/s')
    details = () => Promise.reject(new Error('down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText(/Could not refresh/)).toBeInTheDocument()
    expect(screen.getByText('1.10 TH/s')).toBeInTheDocument()
    console.error.mockRestore()
  })

  it('opens the menu with the keyboard and closes it with Escape', async () => {
    renderPage()
    const trigger = await screen.findByRole('button', { name: 'More actions' })
    act(() => trigger.focus())
    await userEvent.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Copy diagnostics' })).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Open miner web page' })).toHaveAttribute('href', 'http://192.0.2.10')
    await userEvent.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })
})

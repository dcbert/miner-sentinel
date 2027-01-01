import api from '@/lib/api'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeviceControls, { optionsWithCurrent } from '../DeviceControls'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('@/components/ui/toaster', () => ({ toast: vi.fn() }))

const LIMITS = {
  frequency_options: [400, 490, 525, 550, 600],
  voltage_options: [1000, 1100, 1150, 1200],
  min_frequency: 400,
  max_frequency: 600,
  min_voltage: 1000,
  max_voltage: 1200,
  default_frequency: 525,
  default_voltage: 1150,
}

const ONLINE = { last_seen_at: new Date().toISOString(), is_active: true }
const DETAILS = { latest_hardware: { frequency_mhz: 490 }, latest_system: { core_voltage: 1100 } }

let tune
function mockApi(caps, { details = DETAILS, ...extra } = {}) {
  api.get.mockImplementation((url) => {
    if (url.endsWith('/capabilities/')) return Promise.resolve({ data: { capabilities: caps, ...extra } })
    if (url.endsWith('/limits/')) return Promise.resolve({ data: { limits: LIMITS } })
    if (url.endsWith('/tune/')) return Promise.resolve({ data: { run: tune } })
    if (url.endsWith('/details/')) return Promise.resolve({ data: details })
    if (url.endsWith('/collector/status/')) return Promise.resolve({ data: { reachable: true } })
    return Promise.reject(new Error(url))
  })
  api.post.mockResolvedValue({ data: { ok: true } })
}

describe('DeviceControls limits', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tune = null
  })

  it('offers only the device options and shows the stock values', async () => {
    mockApi({ frequency: true, voltage: true })
    render(<DeviceControls make="bitaxe" deviceId="b1" device={ONLINE} />)
    const select = await screen.findByLabelText('Frequency')
    const values = [...select.querySelectorAll('option')].map((o) => o.value).filter(Boolean)
    expect(values).toEqual(['400', '490', '525', '550', '600'])
    expect(screen.getByTestId('stock-line')).toHaveTextContent('Stock: 525 MHz / 1150 mV')
    expect(screen.queryByText(/custom/i)).toBeNull()
  })

  it('sets frequency then voltage on Back to stock', async () => {
    mockApi({ frequency: true, voltage: true })
    render(<DeviceControls make="bitaxe" deviceId="b1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Back to stock' }))
    await userEvent.click(screen.getByRole('button', { name: 'Set stock values' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    expect(api.post.mock.calls[0][1]).toEqual({ action: 'frequency', params: { mhz: 525 } })
    expect(api.post.mock.calls[1][1]).toEqual({ action: 'voltage', params: { millivolts: 1150 } })
  })

  it('keeps the current value only when it is inside the limits', () => {
    expect(optionsWithCurrent([400, 500], '450', 400, 500)).toEqual([400, 450, 500])
    expect(optionsWithCurrent([400, 500], '900', 400, 500)).toEqual([400, 500])
  })
})

describe('AutoTune row', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('starts a run with the chosen limits after a warning', async () => {
    tune = null
    mockApi({ autotune: true })
    render(<DeviceControls make="bitaxe" deviceId="b1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Set up…' }))
    expect(screen.getByText(/shorten its life/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Start auto-tune' }))
    expect(api.post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Start tuning' }))
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    const [url, body] = api.post.mock.calls[0]
    expect(url).toBe('/api/devices/bitaxe/b1/tune/')
    expect(body).toMatchObject({ goal: 'hashrate', limits: { max_temp_c: 65, max_vr_temp_c: 80 }, settle_s: 300, sample_s: 300 })
  })

  it('shows the step table and offers a revert when a run is finished', async () => {
    tune = {
      status: 'completed',
      original: { frequency: 525, voltage: 1100 },
      result: { best_index: 0 },
      restored: null,
      steps: [
        { index: 0, status: 'ok', frequency: 525, voltage: 1150, hashrate_ghs: 1000, power_w: 14, temp_c: 55, vr_temp_c: 60, efficiency_j_th: 14 },
        { index: 1, status: 'limit', frequency: 550, voltage: 1200, reason: 'chip temperature 66.0 C reached the limit of 65 C' },
      ],
    }
    mockApi({ autotune: true })
    render(<DeviceControls make="bitaxe" deviceId="b1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show steps' }))
    expect(screen.getByTestId('tune-step-1')).toHaveTextContent('Limit reached')
    expect(screen.getByTestId('tune-step-0')).toHaveTextContent('Applied')
    await userEvent.click(screen.getByRole('button', { name: /Revert to my settings/ }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/devices/bitaxe/b1/tune/revert/'))
  })

  it('does not mark a step as applied after a revert', async () => {
    tune = {
      status: 'reverted',
      original: { frequency: 525, voltage: 1100 },
      result: { best_index: 0 },
      restored: true,
      steps: [{ index: 0, status: 'ok', frequency: 525, voltage: 1150, hashrate_ghs: 1000, power_w: 14, temp_c: 55, vr_temp_c: 60 }],
    }
    mockApi({ autotune: true })
    render(<DeviceControls make="bitaxe" deviceId="b1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show steps' }))
    expect(screen.getByTestId('tune-step-0')).not.toHaveTextContent('Applied')
  })

  it('offers cancel while a run is active', async () => {
    tune = { status: 'running', original: { workmode: 2 }, steps: [], result: {} }
    mockApi({ autotune: true })
    render(<DeviceControls make="avalon" deviceId="a1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel and restore' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/devices/avalon/a1/tune/cancel/'))
  })
})

describe('Mujina controls', () => {
  const state = (control_state) => ({ latest_system: { control_state } })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends the tuning profile as text after a warning', async () => {
    mockApi({ profile: true }, { details: state({ fan: {}, profile: 'quiet', paused: false }) })
    render(<DeviceControls make="avalon" deviceId="a1" device={ONLINE} />)
    const select = await screen.findByLabelText('Tuning profile')
    expect(select).toHaveValue('quiet')
    await userEvent.selectOptions(select, 'max_hash')
    await userEvent.click(screen.getByRole('button', { name: /apply/i }))
    expect(screen.getByText(/starts its tuning search again/)).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Set profile' }))
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    expect(api.post.mock.calls[0][1]).toEqual({ action: 'profile', params: { profile: 'max_hash' } })
    await waitFor(() => expect(select).toHaveValue('max_hash'))
  })

  it('shows the fan percent without a mode, and an unknown profile', async () => {
    mockApi(
      { profile: true, fan: true, pause: true, resume: true },
      { details: state({ fan: { mode: null, percent: 42 }, profile: null, paused: true }) },
    )
    render(<DeviceControls make="avalon" deviceId="a1" device={ONLINE} />)
    expect(await screen.findByText('42%, mode not reported')).toBeInTheDocument()
    expect(screen.getByText(/its tuner is off/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it.each([
    [false, 'Change pool?', /without a restart/],
    [undefined, 'Change pool and restart?', /will reboot/],
  ])('warns about a pool change when pool_restarts is %s', async (pool_restarts, title, text) => {
    mockApi({ set_pool: true }, { pool_restarts })
    render(<DeviceControls make="avalon" deviceId="a1" device={ONLINE} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Change pool' }))
    await userEvent.type(screen.getByLabelText('Stratum URL'), 'stratum+tcp://pool.example:3333')
    await userEvent.type(screen.getByLabelText('User'), 'worker')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})

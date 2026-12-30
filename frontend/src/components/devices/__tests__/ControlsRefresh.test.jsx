import api from '@/lib/api'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeviceControls from '../DeviceControls'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('@/components/ui/toaster', () => ({ toast: vi.fn() }))

// The shape of /details/: the readings sit next to `device`, and the page merges them in
const READINGS = {
  latest_hardware: { frequency_mhz: 490.0, voltage: 1.1, fan_speed_rpm: 3000, temperature_c: 55.0 },
  latest_system: { core_voltage: 1100, auto_fan_speed: false, fan_speed_percent: 40 },
}
const pageDevice = (readings = READINGS) => ({
  last_seen_at: new Date().toISOString(), is_active: true, ...readings,
})

function mockApi({ details, run = null } = {}) {
  api.get.mockImplementation((url) => {
    if (url.endsWith('/capabilities/')) {
      return Promise.resolve({ data: { capabilities: { fan: true, frequency: true, voltage: true, reboot: true, autotune: true } } })
    }
    if (url.endsWith('/limits/')) {
      return Promise.resolve({ data: { limits: {
        frequency_options: [400, 490, 525], voltage_options: [1000, 1100, 1150],
        min_frequency: 400, max_frequency: 600, min_voltage: 1000, max_voltage: 1200,
      } } })
    }
    if (url.endsWith('/tune/')) return Promise.resolve({ data: { run } })
    if (url.endsWith('/collector/status/')) return Promise.resolve({ data: { reachable: true } })
    return details ? Promise.resolve({ data: details }) : Promise.reject(new Error('no details'))
  })
}

const view = (device) => <DeviceControls make="bitaxe" deviceId="b1" device={device} />

describe('controls values and page refresh', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([
    ['its own request', { details: { device: {}, ...READINGS } }, pageDevice({})],
    ['the page, when that request fails', {}, pageDevice()],
  ])('prefills the current values from %s', async (_, api_, device) => {
    mockApi(api_)
    render(view(device))
    expect(await screen.findByLabelText('Frequency')).toHaveValue('490')
    expect(screen.getByLabelText('Core voltage')).toHaveValue('1100')
    expect(screen.getByLabelText('Fan')).toHaveValue('fixed')
    expect(screen.getByLabelText('Fan speed')).toHaveValue('40')
  })

  it('keeps a typed value and an open confirmation when the page passes a new device', async () => {
    mockApi()
    const { rerender } = render(view(pageDevice()))
    await userEvent.selectOptions(await screen.findByLabelText('Frequency'), '525')
    await userEvent.click(screen.getByRole('button', { name: 'Apply frequency' }))
    rerender(view(pageDevice({ ...READINGS, latest_hardware: { frequency_mhz: 400 } })))
    expect(screen.getByRole('button', { name: 'Set frequency' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText('Frequency')).toHaveValue('525')
  })

  it('keeps the running auto-tune view when the page passes a new device', async () => {
    mockApi({ run: { status: 'running', original: {}, result: {}, steps: [{ index: 0, status: 'running', frequency: 525, voltage: 1100 }] } })
    const { rerender } = render(view(pageDevice()))
    const row = await screen.findByTestId('tune-step-0')
    rerender(view(pageDevice()))
    expect(screen.getByTestId('tune-step-0')).toBe(row)
  })

  it('leaves a missing value empty and offers nothing to send', async () => {
    mockApi()
    render(view(pageDevice({ latest_hardware: { frequency_mhz: 0, voltage: 5.03 }, latest_system: null })))
    expect(await screen.findByLabelText('Frequency')).toHaveValue('')
    expect(screen.getByLabelText('Core voltage')).toHaveValue('')
    expect(screen.getByLabelText('Fan')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /^Apply/ })).toBeNull()
    expect(screen.queryByText(/^0 (MHz|mV)/)).toBeNull()
  })

  it('does not start auto-tune with an emptied limit', async () => {
    mockApi()
    render(view(pageDevice()))
    await userEvent.click(await screen.findByRole('button', { name: 'Set up…' }))
    await userEvent.clear(screen.getByLabelText('Max chip temperature (°C)'))
    expect(screen.getByRole('button', { name: 'Start auto-tune' })).toBeDisabled()
  })
})

describe('mining state after a pause', () => {
  let reading

  beforeEach(() => {
    vi.clearAllMocks()
    reading = { hashrate_ghs: 300, recorded_at: '2026-01-01T00:00:00Z' }
    api.post.mockResolvedValue({ data: { ok: true } })
    api.get.mockImplementation((url) => {
      if (url.endsWith('/capabilities/')) return Promise.resolve({ data: { capabilities: { pause: true, resume: true } } })
      if (url.endsWith('/collector/status/')) return Promise.resolve({ data: { reachable: true } })
      return Promise.resolve({ data: { device: {}, latest_mining: reading } })
    })
  })

  const pause = async () => {
    render(view(pageDevice()))
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    await screen.findByText('Paused')
  }

  const readAfter = async (minutes, hashrate) => {
    reading = { hashrate_ghs: hashrate, recorded_at: `2026-01-01T00:0${minutes}:00Z` }
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + minutes * 60000)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    clock.mockRestore()
  }

  it('stays paused while the miner still reports leftover hashrate', async () => {
    await pause()
    await readAfter(1, 120)
    expect(screen.getByText('Paused')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('shows the reading again after five minutes, and keeps Resume', async () => {
    await pause()
    await readAfter(6, 300)
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('follows the readings once one shows no hashrate', async () => {
    await pause()
    await readAfter(1, 0)
    expect(screen.getByText('Not hashing')).toBeInTheDocument()
    await readAfter(2, 300)
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument()
  })
})

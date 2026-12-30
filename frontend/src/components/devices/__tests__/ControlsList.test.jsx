import api from '@/lib/api'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DeviceControls from '../DeviceControls'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('@/components/ui/toaster', () => ({ toast: vi.fn() }))

const ALL = {
  reboot: true, fan: true, frequency: true, voltage: true, pause: true, resume: true, set_pool: true, autotune: true,
}
const ONLINE = { last_seen_at: new Date().toISOString(), is_active: true }

function mockApi({ caps = ALL, hashrate = 1000, run = null, reachable = true } = {}) {
  const answers = {
    '/capabilities/': { capabilities: caps },
    '/limits/': {
      limits: {
        frequency_options: [490, 525], voltage_options: [1100, 1150],
        min_frequency: 400, max_frequency: 600, min_voltage: 1000, max_voltage: 1200,
      },
    },
    '/tune/': { run },
    '/details/': {
      latest_mining: { recorded_at: '2026-01-01T00:00:00Z', hashrate_ghs: hashrate },
      latest_hardware: { frequency_mhz: 490, fan_speed_rpm: 3000 },
      latest_system: { core_voltage: 1100, auto_fan_speed: true, fan_speed_percent: 64, stratum_url: 'pool.example', stratum_port: 3333 },
    },
    '/collector/status/': { reachable },
  }
  api.get.mockImplementation((url) =>
    Promise.resolve({ data: answers[Object.keys(answers).find((end) => url.endsWith(end))] }))
  api.post.mockResolvedValue({ data: { ok: true } })
}

const show = (make = 'bitaxe') =>
  render(<DeviceControls make={make} deviceId="b1" device={ONLINE} />, { wrapper: MemoryRouter })

describe('controls list', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the current values and no Apply until a value changes', async () => {
    mockApi()
    show()
    expect(await screen.findByLabelText('Frequency')).toHaveValue('490')
    expect(screen.getByText('Automatic, now 64%, 3,000 rpm')).toBeInTheDocument()
    expect(screen.getByText('pool.example:3333')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Apply/ })).toBeNull()

    await userEvent.selectOptions(screen.getByLabelText('Frequency'), '525')
    expect(screen.getByRole('button', { name: 'Apply frequency' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel frequency change' }))
    expect(screen.getByLabelText('Frequency')).toHaveValue('490')
    expect(screen.queryByRole('button', { name: /^Apply/ })).toBeNull()
  })

  it('sends a changed value only after the confirm dialog', async () => {
    mockApi()
    show()
    await userEvent.selectOptions(await screen.findByLabelText('Core voltage'), '1150')
    await userEvent.click(screen.getByRole('button', { name: 'Apply voltage' }))
    expect(api.post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Set voltage' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      '/api/devices/bitaxe/b1/control/', { action: 'voltage', params: { millivolts: 1150 } },
    ))
    expect(screen.queryByRole('button', { name: 'Apply voltage' })).toBeNull()
  })

  it('keeps the chosen value when the miner refuses it', async () => {
    mockApi()
    api.post.mockRejectedValue(new Error('refused'))
    show()
    await userEvent.selectOptions(await screen.findByLabelText('Frequency'), '525')
    await userEvent.click(screen.getByRole('button', { name: 'Apply frequency' }))
    await userEvent.click(screen.getByRole('button', { name: 'Set frequency' }))
    await waitFor(() => expect(api.post).toHaveBeenCalled())
    expect(screen.getByLabelText('Frequency')).toHaveValue('525')
    expect(screen.getByRole('button', { name: 'Apply frequency' })).toBeInTheDocument()
  })

  it('confirms a reboot and a pool change', async () => {
    mockApi()
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Reboot miner' }))
    expect(api.post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Reboot' }))
    await waitFor(() => expect(api.post.mock.calls[0][1]).toEqual({ action: 'reboot', params: {} }))

    await userEvent.click(screen.getByRole('button', { name: 'Change pool' }))
    await userEvent.type(screen.getByLabelText('Stratum URL'), 'new.example:3333')
    await userEvent.type(screen.getByLabelText('User'), 'worker')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(api.post).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Change pool' }))
    await waitFor(() => expect(api.post.mock.calls[1][1]).toEqual({
      action: 'set_pool',
      params: { stratum_url: 'new.example:3333', stratum_user: 'worker', stratum_password: undefined, restart: true },
    }))
  })

  it('offers Pause while hashing and Resume after it', async () => {
    mockApi()
    show()
    expect(await screen.findByText('Running')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
  })

  it('offers Resume when the miner does not hash, and says when the state is unknown', async () => {
    mockApi({ hashrate: 0 })
    const { unmount } = show()
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    unmount()
    mockApi({ hashrate: null })
    show()
    expect(await screen.findByText(/^Unknown/)).toBeInTheDocument()
  })

  it('disables every control when the collector is not reachable', async () => {
    mockApi({ reachable: false })
    show()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reboot miner' })).toBeDisabled())
    for (const name of ['Reboot miner', 'Change pool', 'Pause']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    expect(screen.getByLabelText('Frequency')).toBeDisabled()
    expect(screen.getByLabelText('Fan')).toBeDisabled()
  })

  it('locks the rows an auto-tune run blocks, not fan or pause', async () => {
    mockApi({ run: { status: 'running', original: {}, steps: [], result: {} } })
    show()
    expect(await screen.findByText(/are locked until it ends/)).toBeInTheDocument()
    expect(screen.getByLabelText('Frequency')).toBeDisabled()
    expect(screen.getByLabelText('Core voltage')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reboot miner' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Change pool' })).toBeDisabled()
    expect(screen.getByLabelText('Fan')).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeEnabled()
  })

  it('sends the fan percent the user chose', async () => {
    mockApi()
    show()
    await userEvent.selectOptions(await screen.findByLabelText('Fan'), 'fixed')
    await userEvent.click(screen.getByRole('button', { name: 'Apply fan' }))
    await waitFor(() => expect(api.post.mock.calls[0][1]).toEqual({ action: 'fan', params: { auto: false, percent: 64 } }))
  })

  it('says that a miner has no controls', async () => {
    mockApi({ caps: { reboot: false, fan: false } })
    show('nerdnos')
    expect(await screen.findByText(/No controls available/)).toBeInTheDocument()
  })
})

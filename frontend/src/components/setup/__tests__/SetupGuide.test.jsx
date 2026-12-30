import SetupGuide from '@/components/setup/SetupGuide'
import { isSetupDismissed, suggestSubnet } from '@/components/setup/setupState'
import api from '@/lib/api'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

let devices

function renderGuide() {
  return render(
    <MemoryRouter initialEntries={['/setup']}>
      <Routes>
        <Route path="/setup" element={<SetupGuide />} />
        <Route path="/" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  devices = []
  api.get.mockImplementation((url) => {
    if (url === '/api/devices/') return Promise.resolve({ data: { results: devices } })
    return Promise.resolve({ data: { pool_type: 'ckpool' } })
  })
  api.post.mockImplementation((url, body) => {
    if (url === '/api/devices/') devices = [...devices, { id: 1, ...body }]
    if (url === '/api/devices/test-connection/') return Promise.resolve({ data: { ok: true, make: body.make } })
    return Promise.resolve({ data: {} })
  })
})

describe('suggestSubnet', () => {
  it('suggests a /24 only for a private IPv4 address', () => {
    expect(suggestSubnet('192.168.1.20')).toBe('192.168.1.0/24')
    expect(suggestSubnet('10.0.5.2')).toBe('10.0.5.0/24')
    expect(suggestSubnet('172.20.0.3')).toBe('172.20.0.0/24')
    for (const host of ['umbrel.local', 'localhost', '127.0.0.1', '100.64.1.2', '8.8.8.8', '192.168.1.999']) {
      expect(suggestSubnet(host)).toBe('')
    }
  })
})

describe('SetupGuide', () => {
  it('does not scan until asked, and asks for a subnet when there is none', async () => {
    renderGuide()
    await userEvent.click(screen.getByRole('button', { name: 'Scan network' }))
    expect(screen.getByText(/Enter the subnet of your miners/)).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  })

  it('asks before it adds a miner that does not answer', async () => {
    api.post.mockResolvedValue({ data: { ok: false, error: 'No answer from 192.168.0.10.' } })
    renderGuide()
    await userEvent.type(screen.getByLabelText('IP address'), '192.168.0.10')
    await userEvent.click(screen.getByRole('button', { name: 'Add miner' }))
    expect(await screen.findByText('No answer from 192.168.0.10.')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalledWith('/api/devices/', expect.anything())

    await userEvent.click(screen.getByRole('button', { name: 'Add anyway' }))
    expect(api.post).toHaveBeenCalledWith('/api/devices/', expect.objectContaining({ ip_address: '192.168.0.10' }))
  })

  it('adds a miner by IP, lets pool and alerts be skipped, and ends on the dashboard', async () => {
    renderGuide()
    await userEvent.type(screen.getByLabelText('IP address'), '192.168.0.10')
    await userEvent.click(screen.getByRole('button', { name: 'Add miner' }))
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/devices/', {
        make: 'bitaxe',
        device_name: '192.168.0.10',
        device_id: '192-168-0-10',
        ip_address: '192.168.0.10',
        is_active: true,
      }),
    )

    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText('Waiting for data')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open dashboard' }))
    expect(screen.getByText('Dashboard page')).toBeInTheDocument()
    expect(isSetupDismissed()).toBe(true)
  })

  it('saves the pool and one alert channel with the existing setting fields', async () => {
    devices = [{ id: 1, device_name: 'A', ip_address: '192.168.0.10', is_active: true }]
    renderGuide()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await userEvent.type(screen.getByLabelText('Your Bitcoin address'), 'example-address')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(api.post).toHaveBeenLastCalledWith('/api/settings/collector/', {
      pool_type: 'ckpool',
      ckpool_address: 'example-address',
      ckpool_url: 'https://eusolo.ckpool.org',
    })

    await userEvent.selectOptions(await screen.findByLabelText('Channel'), 'ntfy')
    await userEvent.type(screen.getByLabelText('Topic URL'), 'https://ntfy.example/topic')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(api.post).toHaveBeenLastCalledWith('/api/settings/collector/', {
      ntfy_enabled: true,
      ntfy_url: 'https://ntfy.example/topic',
    })
  })

  it('remembers that it was closed', async () => {
    renderGuide()
    await userEvent.click(screen.getByRole('button', { name: 'Close guide' }))
    expect(screen.getByText('Dashboard page')).toBeInTheDocument()
    expect(isSetupDismissed()).toBe(true)
  })
})

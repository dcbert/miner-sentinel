import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DataRouter from '../../test/DataRouter'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const miner = { id: 1, make: 'bitaxe', device_id: 'garage', device_name: 'Garage', ip_address: '192.0.2.10', is_active: true }

let down

const renderAt = (tab) =>
  render(
    <ThemeProvider>
      <DataRouter initialEntries={[`/settings?tab=${tab}`]}>
        <SettingsPage />
      </DataRouter>
    </ThemeProvider>,
  )

beforeEach(() => {
  down = true
  api.get.mockImplementation((url) => {
    if (down) return Promise.reject(new Error('down'))
    if (url === '/api/devices/') return Promise.resolve({ data: { results: [miner] } })
    if (url === '/api/settings/collector/') return Promise.resolve({ data: { polling_interval_minutes: 3 } })
    return Promise.resolve({ data: null })
  })
})

describe('Settings when loading fails', () => {
  it('shows an error with Retry, not an empty list', async () => {
    renderAt('devices')
    expect(await screen.findByText('Could not load your miners')).toBeInTheDocument()
    expect(screen.queryByText(/No miners yet/)).not.toBeInTheDocument()

    down = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('link', { name: 'Garage' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '1 miner' })).toBeInTheDocument()
  })

  it.each(['pool', 'data', 'alerts'])('shows no default values on the %s tab', async (tab) => {
    renderAt(tab)
    expect(await screen.findByText('Could not load settings')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
  })

  it('fills the form after Retry', async () => {
    renderAt('data')
    await screen.findByText('Could not load settings')
    down = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByLabelText('Polling interval')).toHaveValue(3)
  })
})

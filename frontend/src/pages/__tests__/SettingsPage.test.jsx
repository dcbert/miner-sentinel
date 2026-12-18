import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const collector = {
  polling_interval_minutes: 2,
  pool_type: 'ckpool',
  notification_rules: {
    hashrate_stagnation: { enabled: true, label: 'Hashrate stagnation', threshold_collections: 3 },
  },
}

function renderAt(url) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <SettingsPage />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('SettingsPage tabs', () => {
  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url === '/api/settings/collector/') return Promise.resolve({ data: collector })
      if (url === '/api/devices/') return Promise.resolve({ data: { results: [] } })
      return Promise.resolve({ data: null })
    })
  })

  it('opens Alerts for the old notifications link and warns when no channel is on', async () => {
    renderAt('/settings?tab=notifications')
    expect(await screen.findByText(/No channel is on\. Alerts are only saved in Activity\./)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Alerts/ })).toHaveAttribute('data-state', 'active')
  })

  it('shows alert durations in minutes and the save bar after an edit', async () => {
    renderAt('/settings?tab=alerts')
    const flat = await screen.findByLabelText('Flat for (minutes)')
    expect(flat).toHaveValue(6)
    expect(screen.queryByText('Unsaved changes', { selector: 'p' })).not.toBeInTheDocument()

    await userEvent.clear(flat)
    await userEvent.type(flat, '10')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })
})

import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DataRouter from '../../test/DataRouter'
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
      <DataRouter initialEntries={[url]}>
        <SettingsPage />
      </DataRouter>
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
    const flat = await screen.findByLabelText('Hashrate stagnation: minutes without change')
    expect(flat).toHaveValue(6)
    expect(screen.queryByText('Unsaved changes', { selector: 'p' })).not.toBeInTheDocument()

    await userEvent.clear(flat)
    await userEvent.type(flat, '10')
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })
})

describe('SettingsPage unsaved values', () => {
  let server

  beforeEach(() => {
    server = {
      polling_interval_minutes: 3,
      telegram_enabled: true,
      telegram_chat_id: '1',
      telegram_bot_token_configured: true,
      notification_rules: {},
    }
    api.get.mockImplementation((url) => {
      if (url === '/api/settings/collector/') return Promise.resolve({ data: { ...server } })
      if (url === '/api/devices/') return Promise.resolve({ data: { results: [] } })
      return Promise.resolve({ data: null })
    })
  })

  it('brings a removed secret back on Discard', async () => {
    renderAt('/settings?tab=alerts')
    const row = await screen.findByRole('button', { name: /^Telegram/ })
    const before = row.textContent
    fireEvent.click(row)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Telegram bot token' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(screen.getByRole('button', { name: /^Telegram/ })).toHaveTextContent(before)
    expect(screen.getByRole('button', { name: 'Remove Telegram bot token' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('keeps a value typed while a save is running', async () => {
    let finish
    api.post.mockImplementation(
      (url, body) =>
        new Promise((resolve) => {
          finish = () => {
            server = { ...server, ...body }
            resolve({ data: {} })
          }
        }),
    )
    renderAt('/settings?tab=data')
    const interval = await screen.findByLabelText('Polling interval')
    fireEvent.change(interval, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.change(screen.getByLabelText(/Keep history for/), { target: { value: '200' } })
    await act(async () => finish())

    expect(screen.getByLabelText(/Keep history for/)).toHaveValue(
      screen.getByLabelText(/Keep history for/).type === 'number' ? 200 : '200',
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })
})

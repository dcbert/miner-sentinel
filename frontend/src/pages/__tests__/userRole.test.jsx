import { ThemeProvider } from '@/components/theme-provider'
import { attentionRows } from '@/components/dashboard/attention'
import AdvisorPanel from '@/components/devices/AdvisorPanel'
import CollectorBanner from '@/components/feedback/CollectorBanner'
import api from '@/lib/api'
import { AuthProvider } from '@/lib/AuthContext'
import { isProblemEvent } from '@/lib/activity'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DataRouter from '../../test/DataRouter'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const advice = {
  kind: 'high_temp', title: 'Garage at 90 °C', detail: null,
  device: { make: 'bitaxe', device_id: 'b1', name: 'Garage' },
  actions: [{ label: 'Fan 100%', control: { action: 'fan', params: {} }, confirm: false }],
}

function show(role, element, url = '/') {
  localStorage.setItem('sessionToken', 'x')
  api.get.mockImplementation((path) => {
    if (path === '/api/auth/user/') return Promise.resolve({ data: { authenticated: true, user: { id: 1, username: 'kid', role } } })
    if (path === '/api/advisor/') return Promise.resolve({ data: { suggestions: [advice] } })
    if (path === '/api/devices/') return Promise.resolve({ data: { results: [] } })
    return Promise.resolve({ data: { pool_type: 'ckpool', notification_rules: {} } })
  })
  return render(
    <ThemeProvider>
      <DataRouter initialEntries={[url]}>
        <AuthProvider>{element}</AuthProvider>
      </DataRouter>
    </ThemeProvider>,
  )
}

const called = () => api.get.mock.calls.map(([url]) => url)

beforeEach(() => vi.clearAllMocks())

describe('a user without the admin role', () => {
  it('sees only the own account, appearance and about in Settings', async () => {
    show('user', <SettingsPage />, '/settings?tab=alerts')
    expect(await screen.findByRole('button', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Account', 'Appearance', 'About'])
    expect(called()).not.toContain('/api/settings/collector/')
  })

  it('gets advice without the buttons that change a miner', async () => {
    show('user', <AdvisorPanel />)
    await userEvent.click(await screen.findByRole('button', { name: '1 suggestion' }))
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fan 100%' })).not.toBeInTheDocument()
  })

  it('gets no link to settings that cannot be opened', async () => {
    show('user', <CollectorBanner reachable={false} />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('an admin', () => {
  it('sees all settings and the buttons', async () => {
    const page = show('admin', <SettingsPage />, '/settings?tab=pool')
    expect(await screen.findByLabelText('Bitcoin address')).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(7)
    page.unmount()
    show('admin', <AdvisorPanel />)
    await userEvent.click(await screen.findByRole('button', { name: '1 suggestion' }))
    expect(await screen.findByRole('button', { name: 'Fan 100%' })).toBeInTheDocument()
  })
})

describe('a failed command', () => {
  const event = {
    id: 1, event_type: 'user_reboot', severity: 'warn', device_name: 'Garage', device_make: 'bitaxe', device_key: 'b1',
    message: 'FAILED: reboot on Garage (bitaxe:b1)', payload: { action: 'reboot', success: false, error: 'No answer' },
  }

  it('needs attention, in plain words', () => {
    expect(isProblemEvent(event)).toBe(true)
    expect(attentionRows({ events: [event] })[0]).toMatchObject({
      name: 'Garage', text: 'Could not restart the miner: No answer',
    })
    expect(isProblemEvent({ event_type: 'user_added', severity: 'warn' })).toBe(false)
  })
})

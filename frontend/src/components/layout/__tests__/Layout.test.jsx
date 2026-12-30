import Layout from '@/components/layout/Layout'
import { ThemeProvider } from '@/components/theme-provider'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const user = { username: 'satoshi', email: 'admin@umbrel.local' }
const logout = vi.fn()

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user, logout }) }))
vi.mock('@/components/feedback/BlockFoundBanner', () => ({ default: () => null }))

const renderAt = (path) =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <TimeRangeProvider>
          <Layout>content</Layout>
        </TimeRangeProvider>
      </MemoryRouter>
    </ThemeProvider>,
  )

describe('Layout', () => {
  it('shows the page title once and no subtitle', () => {
    renderAt('/activity')
    expect(screen.getByRole('heading', { level: 1, name: 'Activity' })).toBeInTheDocument()
    expect(screen.queryByText(/fleet events/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^time range/i })).toBeInTheDocument()
  })

  it('leaves the heading of a miner page to the page', () => {
    renderAt('/devices/bitaxe/garage')
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.queryByText(/hardware detail|^Miner$|^Device$/i)).not.toBeInTheDocument()
  })

  it('has no time range in Settings', () => {
    renderAt('/settings')
    expect(screen.queryByRole('button', { name: /^time range/i })).not.toBeInTheDocument()
  })

  it.each([
    ['succeeds', (done) => done.resolve()],
    ['fails', (done) => done.reject(new Error('down'))],
  ])('opens the login page only after the logout %s', async (_, finish) => {
    const done = {}
    logout.mockReturnValueOnce(new Promise((resolve, reject) => Object.assign(done, { resolve, reject })))
    const location = { href: '/' }
    vi.stubGlobal('location', location)
    renderAt('/')

    await userEvent.click(screen.getByRole('button', { name: /log ?out|sign out/i }))
    expect(location.href).toBe('/')

    await act(async () => finish(done))
    expect(location.href).toBe('/login')
    vi.unstubAllGlobals()
  })

  it('hides a placeholder e-mail address', () => {
    renderAt('/')
    expect(screen.getByText('satoshi')).toBeInTheDocument()
    expect(screen.queryByText('admin@umbrel.local')).not.toBeInTheDocument()
  })

  it('traps focus in the phone menu and closes it with Escape', async () => {
    const actor = userEvent.setup()
    renderAt('/')
    const trigger = screen.getByRole('button', { name: 'Open menu' })

    await actor.click(trigger)
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    expect(menu).toContainElement(document.activeElement)
    for (let i = 0; i < 15; i += 1) await actor.tab()
    expect(menu).toContainElement(document.activeElement)
    expect(within(menu).getByRole('link', { name: 'Settings' })).toBeInTheDocument()

    await actor.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})

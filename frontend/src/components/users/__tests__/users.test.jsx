import App from '@/App'
import TemporaryPasswordDialog from '@/components/users/TemporaryPasswordDialog'
import UsersSettings from '@/components/users/UsersSettings'
import api from '@/lib/api'
import { useAuth } from '@/lib/AuthContext'
import LoginPage from '@/pages/LoginPage'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

vi.mock('@/lib/AuthContext', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useAuth: vi.fn(actual.useAuth) }
})

const admin = { id: 1, username: 'boss', role: 'admin', must_change_password: false }
const rows = [
  { id: 1, username: 'boss', role: 'admin', is_active: true, last_login: null, is_you: true },
  { id: 2, username: 'family', role: 'user', is_active: true, last_login: null, must_change_password: true },
]
const rejected = (status, data) => Promise.reject({ response: { status, data } })
const asUser = (user) => vi.mocked(useAuth).mockReturnValue({ user, updateUser: vi.fn() })

beforeEach(async () => {
  const actual = await vi.importActual('@/lib/AuthContext')
  vi.mocked(useAuth).mockReset()
  vi.mocked(useAuth).mockImplementation(actual.useAuth)
  api.get.mockResolvedValue({ data: {} })
})

describe('Users settings', () => {
  it('shows a normal user only the own account', () => {
    asUser({ ...admin, role: 'user' })
    render(<UsersSettings />)
    expect(screen.getByText('Your account')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add user' })).not.toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalledWith('/api/users/')
  })

  it('adds a user and shows the temporary password once', async () => {
    asUser(admin)
    api.get.mockResolvedValue({ data: { users: rows } })
    api.post.mockResolvedValue({ data: { user: { username: 'kid' }, temporary_password: 'abcde-fghjk' } })
    render(<UsersSettings />)
    expect(await screen.findByText('Must change password')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove boss' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Add user' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('A user can see all miners and results, but not control miners or change settings.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Username'), 'kid')
    const password = within(dialog).getByLabelText('Your password')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    await userEvent.type(password, 'my admin password')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add user' }))

    expect(api.post).toHaveBeenCalledWith('/api/users/', {
      admin_password: 'my admin password', username: 'kid', role: 'user',
    })
    expect(await screen.findByLabelText('Temporary password')).toHaveValue('abcde-fghjk')
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByLabelText('Temporary password')).not.toBeInTheDocument()
  })

  it('sends the admin password with a remove and shows a wrong one', async () => {
    asUser(admin)
    api.get.mockResolvedValue({ data: { users: rows } })
    api.delete.mockImplementation(() => rejected(400, { errors: { admin_password: ['This password is not correct.'] } }))
    render(<UsersSettings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove family' }))
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Your password'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: 'Remove user' }))
    expect(api.delete).toHaveBeenCalledWith('/api/users/2/', { data: { admin_password: 'nope' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('This password is not correct.')
  })

  it('checks the new password before it sends the change', async () => {
    asUser({ ...admin, role: 'user' })
    render(<UsersSettings />)
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    await userEvent.type(screen.getByLabelText('Current password'), 'the old password')
    await userEvent.type(screen.getByLabelText('New password'), 'short')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(screen.getByRole('alert')).toHaveTextContent('at least 12')

    await userEvent.type(screen.getByLabelText('New password'), ' but now long')
    await userEvent.type(screen.getByLabelText('Repeat new password'), 'something else')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(screen.getByRole('alert')).toHaveTextContent('not the same')
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('changes the username with the password', async () => {
    asUser(admin)
    api.get.mockResolvedValue({ data: { users: rows } })
    api.patch.mockResolvedValue({ data: { user: { ...admin, username: 'chief' } } })
    render(<UsersSettings />)
    await userEvent.click(screen.getByRole('button', { name: 'Change username' }))
    const name = screen.getByLabelText('Username')
    await userEvent.clear(name)
    await userEvent.type(name, 'chief')
    await userEvent.type(screen.getByLabelText('Password to confirm'), 'my password here')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change username' }))
    expect(api.patch).toHaveBeenCalledWith('/api/auth/user/', {
      username: 'chief', current_password: 'my password here',
    })
  })
})

describe('Temporary password copy', () => {
  it('copies without the clipboard API', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('plain http'))
    document.execCommand = vi.fn(() => true)
    render(<TemporaryPasswordDialog result={{ username: 'kid', password: 'abcde' }} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    document.execCommand = vi.fn(() => false)
    await user.click(screen.getByRole('button', { name: 'Copied' }))
    expect(screen.getByRole('alert')).toHaveTextContent('copy it yourself')
    delete document.execCommand
  })
})

describe('Login page', () => {
  it('explains recovery without sending a request', async () => {
    render(<LoginPage onLogin={() => {}} />)
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/auth/csrf/'))
    api.get.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('docker exec -it minersentinel-backend python manage.py reset_password'))
      .toBeInTheDocument()
    expect(within(dialog).getByText(/Terminal → App → MinerSentinel/)).toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('shows how long to wait', async () => {
    api.post.mockImplementation(() => rejected(429, { error: 'Too many wrong passwords. Try again in 2 minutes.' }))
    render(<LoginPage onLogin={() => {}} />)
    await userEvent.type(screen.getByLabelText('Username'), 'boss')
    await userEvent.type(screen.getByLabelText('Password'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 2 minutes.')
  })
})

describe('Forced password change', () => {
  it('shows only that page, also when the server asks later', async () => {
    localStorage.setItem('sessionToken', 'x')
    window.history.pushState({}, '', '/settings?tab=about')
    api.get.mockImplementation((url) => Promise.resolve({
      data: url === '/api/auth/user/' ? { authenticated: true, user: admin } : {},
    }))
    render(<App />)
    await screen.findByText('About MinerSentinel')

    act(() => window.__authPasswordRequired())

    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

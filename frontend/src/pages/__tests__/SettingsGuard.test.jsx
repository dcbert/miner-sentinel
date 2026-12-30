import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const saved = { polling_interval_minutes: 3, energy_rate: 0.2, notification_rules: {} }

beforeEach(() => {
  api.post.mockReset()
  api.post.mockResolvedValue({ data: {} })
  api.get.mockImplementation((url) => {
    if (url === '/api/settings/collector/') return Promise.resolve({ data: { ...saved } })
    if (url === '/api/devices/') return Promise.resolve({ data: { results: [] } })
    return Promise.resolve({ data: null })
  })
})

function renderSettings() {
  const router = createMemoryRouter(
    [
      { path: '/mining', element: <p>Mining page</p> },
      {
        path: '/settings',
        element: (
          <>
            <Link to="/settings?tab=appearance">Account link</Link>
            <Link to="/mining">Menu link</Link>
            <SettingsPage />
          </>
        ),
      },
    ],
    { initialEntries: ['/mining', '/settings?tab=data'], initialIndex: 1 },
  )
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return router
}

const edit = async () => fireEvent.change(await screen.findByLabelText('Polling interval'), { target: { value: '7' } })
const where = (router) => router.state.location.pathname + router.state.location.search
const reload = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('number fields', () => {
  it('keeps an empty field while typing and sends what was typed', async () => {
    renderSettings()
    const interval = await screen.findByLabelText('Polling interval')
    await userEvent.clear(interval)
    expect(interval).toHaveValue(null)
    await userEvent.type(interval, '5')
    expect(interval).toHaveValue(5)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.post).toHaveBeenCalledWith(
      '/api/settings/collector/',
      expect.objectContaining({ polling_interval_minutes: 5 }),
    )
  })

  it('uses the fallback when the field is left empty', async () => {
    renderSettings()
    const price = await screen.findByLabelText('Electricity price')
    await userEvent.clear(price)
    await userEvent.tab()
    expect(price).toHaveValue(0)
  })
})

describe('unsaved changes', () => {
  it.each(['Account link', 'Menu link'])('asks before the %s drops them', async (name) => {
    const router = renderSettings()
    await edit()
    await userEvent.click(screen.getByRole('link', { name }))
    expect(screen.getByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }))
    expect(where(router)).toBe('/settings?tab=data')
    expect(screen.getByLabelText('Polling interval')).toHaveValue(7)

    await userEvent.click(screen.getByRole('link', { name }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(where(router)).not.toBe('/settings?tab=data'))
  })

  it('does not ask again when Stay returns the focus to a tab', async () => {
    renderSettings()
    await edit()
    await userEvent.click(screen.getByRole('tab', { name: 'Pool' }))
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks on Back and on reload', async () => {
    const router = renderSettings()
    await screen.findByLabelText('Polling interval')
    expect(reload()).toBe(false)
    await edit()
    expect(reload()).toBe(true)

    await act(() => router.navigate(-1))
    expect(screen.getByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(await screen.findByText('Mining page')).toBeInTheDocument()
    expect(reload()).toBe(false)
  })
})

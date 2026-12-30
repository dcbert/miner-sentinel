import { ThemeProvider } from '@/components/theme-provider'
import api from '@/lib/api'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DataRouter from '../../test/DataRouter'
import SettingsPage from '../SettingsPage'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const NO_ANSWER = 'No answer from 192.168.1.50 on port 80. Check the IP and that the miner is on.'

function answerTest(data) {
  api.post.mockImplementation((url) =>
    Promise.resolve({ data: url === '/api/devices/test-connection/' ? data : {} }),
  )
}

const saves = () => api.post.mock.calls.filter(([url]) => url === '/api/devices/')

async function fillAddDialog() {
  render(
    <ThemeProvider>
      <DataRouter initialEntries={['/settings?tab=devices']}>
        <SettingsPage />
      </DataRouter>
    </ThemeProvider>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Add miner' }))
  await userEvent.type(screen.getByLabelText('Name'), 'Garage')
  await userEvent.type(screen.getByLabelText('IP address'), '192.168.1.50')
}

const submit = (name) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))

describe('Add miner connection test', () => {
  beforeEach(() => {
    api.post.mockReset()
    api.get.mockImplementation((url) =>
      Promise.resolve({ data: url === '/api/devices/' ? { results: [] } : null }),
    )
  })

  it('says what it found without saving', async () => {
    answerTest({ ok: true, make: 'bitaxe', model: 'BM1370' })
    await fillAddDialog()
    await submit('Test connection')
    expect(await screen.findByText(/Found Bitaxe \(BM1370\)/)).toBeInTheDocument()
    expect(saves()).toHaveLength(0)
  })

  it('saves at once when the miner answers', async () => {
    answerTest({ ok: true, make: 'bitaxe', model: 'BM1370' })
    await fillAddDialog()
    await submit('Add miner')
    await waitFor(() => expect(saves()).toHaveLength(1))
  })

  it('asks before it saves a miner that does not answer', async () => {
    answerTest({ ok: false, error: NO_ANSWER })
    await fillAddDialog()
    await submit('Add miner')
    expect(await screen.findByText(NO_ANSWER)).toBeInTheDocument()
    expect(saves()).toHaveLength(0)

    await submit('Add anyway')
    await waitFor(() => expect(saves()).toHaveLength(1))
  })

  it('drops the confirmation when the address changes', async () => {
    answerTest({ ok: false, error: NO_ANSWER })
    await fillAddDialog()
    await submit('Add miner')
    await screen.findByText(NO_ANSWER)

    await userEvent.type(screen.getByLabelText('IP address'), '1')
    expect(screen.queryByText(NO_ANSWER)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add anyway' })).not.toBeInTheDocument()
  })
})

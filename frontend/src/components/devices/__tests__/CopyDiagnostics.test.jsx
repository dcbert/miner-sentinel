import api from '@/lib/api'
import { toast } from '@/components/ui/toaster'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CopyDiagnostics from '../CopyDiagnostics'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn() } }))
vi.mock('@/components/ui/toaster', () => ({ toast: vi.fn() }))

function setClipboard(value) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

describe('CopyDiagnostics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: { ok: true, text: 'report text' } })
  })
  afterEach(() => setClipboard(undefined))

  async function click() {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue()
    render(<CopyDiagnostics make="avalon" deviceId="a1" />)
    return { user, writeText, button: screen.getByRole('button', { name: 'Copy diagnostics' }) }
  }

  it('copies the report to the clipboard', async () => {
    const { user, writeText, button } = await click()
    setClipboard({ writeText })
    await user.click(button)
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('report text'))
    expect(api.get).toHaveBeenCalledWith('/api/devices/avalon/a1/diagnostics/', {
      params: { app_version: expect.stringMatching(/^v\d/) },
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows selectable text when there is no clipboard', async () => {
    const { user, button } = await click()
    setClipboard(undefined)
    await user.click(button)
    const box = await screen.findByLabelText('Diagnostics text')
    expect(box).toHaveValue('report text')
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    expect(box.selectionEnd - box.selectionStart).toBe('report text'.length)
  })

  it('reports a failed request', async () => {
    api.get.mockRejectedValue({ response: { data: { error: 'Data collector service unavailable' } } })
    const { user, button } = await click()
    await user.click(button)
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Data collector service unavailable' })),
    )
  })
})

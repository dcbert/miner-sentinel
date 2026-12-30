import BlockFoundBanner from '@/components/feedback/BlockFoundBanner'
import api from '@/lib/api'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const event = (id, acknowledged_at = null) => ({
  id,
  event_type: 'block_found',
  message: `message ${id}`,
  created_at: new Date().toISOString(),
  acknowledged_at,
  device_make: 'bitaxe',
  device_key: 'd1',
})

describe('BlockFoundBanner', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows unacknowledged blocks until they are acknowledged', async () => {
    api.get.mockResolvedValue({ data: { results: [event(1), event(2, '2026-01-01T00:00:00Z')] } })
    api.post.mockResolvedValue({})
    render(<MemoryRouter><BlockFoundBanner /></MemoryRouter>)

    expect(await screen.findByText('message 1')).toBeInTheDocument()
    expect(screen.queryByText('message 2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }))
    await waitFor(() => expect(screen.queryByText('message 1')).not.toBeInTheDocument())
    expect(api.post).toHaveBeenCalledWith('/api/activity/1/acknowledge/')
  })
})

import WhatsNewDialog from '@/components/release/WhatsNewDialog'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/release', () => ({
  RELEASE: {
    version: '9.0.0',
    sections: [{ title: 'Added', items: ['**Scan** — set a subnet (e.g. `10.0.0.0/24`). More words here.'] }],
  },
  hasUnseenReleaseNotes: () => true,
  markReleaseNotesSeen: vi.fn(),
}))

describe('WhatsNewDialog details', () => {
  it('shows the first sentence until asked for the rest', async () => {
    render(<WhatsNewDialog />)
    expect(screen.getByText('10.0.0.0/24')).toBeInTheDocument()
    expect(screen.queryByText(/More words here/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(screen.getByText(/More words here/)).toBeInTheDocument()
  })
})

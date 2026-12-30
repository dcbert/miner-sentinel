import { dismissSetup } from '@/components/setup/setupState'
import api from '@/lib/api'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OverviewDashboard from '../OverviewDashboard'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

function renderOverview() {
  return render(
    <TimeRangeProvider>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<OverviewDashboard />} />
          <Route path="/setup" element={<p>Setup page</p>} />
        </Routes>
      </MemoryRouter>
    </TimeRangeProvider>,
  )
}

describe('Overview on an empty install', () => {
  beforeEach(() => {
    api.get.mockImplementation((url) =>
      Promise.resolve({
        data: url === '/api/overview/analytics/' ? { overview: { total_devices: 0 } } : null,
      }),
    )
  })

  it('opens the setup guide', async () => {
    renderOverview()
    expect(await screen.findByText('Setup page')).toBeInTheDocument()
  })

  it('stays on Overview after the guide was closed, with a way back', async () => {
    dismissSetup()
    renderOverview()
    expect(await screen.findByRole('button', { name: 'Open setup guide' })).toBeInTheDocument()
  })
})

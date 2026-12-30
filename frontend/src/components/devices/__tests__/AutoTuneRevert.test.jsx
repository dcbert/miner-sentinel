import api from '@/lib/api'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AutoTune from '../AutoTune'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('@/components/ui/toaster', () => ({ toast: vi.fn() }))

const run = (status, restored) => ({
  status,
  restored,
  original: { frequency: 525, voltage: 1100 },
  steps: [],
})

describe('AutoTune revert', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each(['failed', 'cancelled', 'interrupted'])(
    'offers revert when a %s run could not restore the settings',
    async (status) => {
      api.get.mockResolvedValue({ data: { run: run(status, false) } })
      render(<AutoTune make="bitaxe" deviceId="b1" />)
      expect(await screen.findByRole('button', { name: /Revert to my settings/ })).toBeInTheDocument()
    },
  )

  it('offers no revert when the settings were already restored', async () => {
    api.get.mockResolvedValue({ data: { run: run('cancelled', true) } })
    render(<AutoTune make="bitaxe" deviceId="b1" />)
    await screen.findByTestId('tune-run')
    expect(screen.queryByRole('button', { name: /Revert to my settings/ })).toBeNull()
  })
})

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CollectorState from '@/components/settings/CollectorState'

describe('CollectorState', () => {
  it('is not healthy when no miner answered', () => {
    render(
      <CollectorState collector={{ reachable: true, status: 'unhealthy', devices_total: 2, devices_answered: 0 }} />,
    )
    expect(screen.getByText('No miner answering')).toBeInTheDocument()
    expect(screen.getByText('0 of 2 miners answered at the last poll')).toBeInTheDocument()
    expect(screen.queryByText('Healthy')).not.toBeInTheDocument()
  })

  it('stays neutral without devices', () => {
    render(<CollectorState collector={{ reachable: true, status: 'no_devices', devices_total: 0 }} />)
    expect(screen.getByText('No miners')).toBeInTheDocument()
    expect(screen.queryByText(/answered/)).not.toBeInTheDocument()
  })
})

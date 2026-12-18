import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import FirmwareStatus, { UpdateMarker } from '../FirmwareStatus'

const update = {
  state: 'update_available',
  installed_version: 'v2.15.4',
  latest_version: 'v2.15.5',
  release_url: 'https://github.com/bitaxeorg/ESP-Miner/releases/tag/v2.15.5',
  published_at: '2026-12-10T08:30:00Z',
}

describe('FirmwareStatus', () => {
  it('links to the release notes when an update exists', () => {
    render(<FirmwareStatus entry={update} />)
    expect(screen.getByText('v2.15.5 available')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Release notes' })).toHaveAttribute('href', update.release_url)
  })

  it('shows Up to date without a link', () => {
    render(<FirmwareStatus entry={{ state: 'up_to_date', installed_version: 'v2.15.4' }} />)
    expect(screen.getByText('Up to date')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('renders nothing without an entry', () => {
    const { container } = render(<FirmwareStatus entry={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('marks only devices with an update', () => {
    const { rerender, container } = render(<UpdateMarker entry={update} />)
    expect(screen.getByText('Update')).toBeInTheDocument()
    rerender(<UpdateMarker entry={{ state: 'up_to_date' }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

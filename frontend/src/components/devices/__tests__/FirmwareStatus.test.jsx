import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { UpdateMarker } from '../FirmwareStatus'

describe('UpdateMarker', () => {
  it('marks only devices with an update', () => {
    const { rerender, container } = render(<UpdateMarker entry={{ state: 'update_available', latest_version: 'v2.15.5' }} />)
    expect(screen.getByText('Update')).toBeInTheDocument()
    rerender(<UpdateMarker entry={{ state: 'up_to_date' }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

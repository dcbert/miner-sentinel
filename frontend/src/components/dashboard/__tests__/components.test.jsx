import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChartsSkeleton, FleetSkeleton } from '../DashboardSkeleton';

describe('Overview loading state', () => {
  it('renders without crashing', () => {
    const { container } = render(<><FleetSkeleton /><ChartsSkeleton /></>)
    expect(container.firstChild).toBeTruthy()
  })

  it('marks both halves as loading', () => {
    const { container } = render(<><FleetSkeleton /><ChartsSkeleton /></>)
    expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(2)
  })
})

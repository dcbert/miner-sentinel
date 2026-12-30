import { render, screen } from '@testing-library/react'
import { cloneElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { bucketFields } from '@/lib/chartBuckets'
import { formatHashrate } from '@/lib/formatters'
import ChartTooltip from '../ChartTooltip'
import { breakGaps } from '../chartUtils'
import MetricChart from '../MetricChart'

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => cloneElement(children, { width: 600, height: 300 }),
  }
})

const HOUR = 3600000
const start = Date.UTC(2025, 0, 1)
const row = (hour) => ({
  time: new Date(start + hour * HOUR).toISOString(),
  hashrate: 500,
  hashrate_min: 100,
  hashrate_max: 9000,
})
const series = [{ key: 'hashrate', name: 'Hashrate', metric: 'hashrate', type: 'area', format: formatHashrate }]
const axisLabels = (container) =>
  [...container.querySelectorAll('.recharts-yAxis .recharts-cartesian-axis-tick-value')].map((t) => t.textContent)

describe('MetricChart with bucketed rows', () => {
  it('draws the min-max band, fits the axis to it and says what a point is', () => {
    const { container } = render(
      <MetricChart data={[row(0), row(4), row(8)]} series={series} bucketHours={4} height={300} />,
    )
    expect(container.querySelector('.metric-band path')).toBeInTheDocument()
    expect(axisLabels(container).at(-1)).toMatch(/^10(\.0)?\u00a0TH\/s$/)
    expect(screen.getByText(/average per 4 hours\. The band shows/)).toBeInTheDocument()
  })

  it('breaks the line and the band where one bucket is missing', () => {
    const { container } = render(
      <MetricChart data={[row(0), row(1), row(3), row(4)]} series={series} bucketHours={1} height={300} />,
    )
    const line = container.querySelector('.recharts-line-curve').getAttribute('d')
    expect(line.match(/M/g)).toHaveLength(2)
    expect(container.querySelector('.metric-band path').getAttribute('d').match(/M/g)).toHaveLength(2)
  })

  it('has no band and no note for raw samples', () => {
    const data = [0, 1, 2].map((i) => ({ time: row(i).time, hashrate: 500 }))
    const { container } = render(<MetricChart data={data} series={series} height={300} />)
    expect(container.querySelector('.metric-band')).not.toBeInTheDocument()
    expect(screen.queryByText(/Each point/)).not.toBeInTheDocument()
  })

  it('shows the lowest and highest value in the tooltip', () => {
    render(
      <ChartTooltip
        active
        payload={[{ dataKey: 'hashrate', value: 500, payload: row(0) }]}
        series={[{ ...series[0], color: 'red' }]}
        formatLabel={(v) => v}
      />,
    )
    expect(screen.getByText('100 GH/s to 9.00 TH/s')).toBeInTheDocument()
  })
})

describe('bucketFields', () => {
  it('leaves raw samples alone and keeps a missing bucket value as null', () => {
    expect(bucketFields({ power_watts: 5 }, { power: 'power_watts' })).toEqual({})
    expect(
      bucketFields({ power_watts: null, power_watts_min: null, power_watts_max: null }, { power: 'power_watts' }),
    ).toEqual({ power: null, power_min: null, power_max: null })
  })
})

describe('breakGaps with a known step', () => {
  it('breaks between two buckets that are not neighbours', () => {
    expect(breakGaps([row(0), row(8)], 'time', 1.5, 4 * HOUR)).toHaveLength(3)
  })
})

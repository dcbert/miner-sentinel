import { render, screen } from '@testing-library/react'
import { cloneElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { averageRows, averageStep, periodLabel } from '@/lib/chartBuckets'
import { formatHashrate, formatTemp } from '@/lib/formatters'
import { TimeRangeProvider } from '@/lib/TimeRangeContext'
import ChartFrame from '../ChartFrame'
import { padExtent } from '../chartUtils'
import MetricChart from '../MetricChart'

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => cloneElement(children, { width: 600, height: 300 }),
  }
})

const MINUTE = 60000
const HOUR = 60 * MINUTE
const series = [{ key: 'hashrate', name: 'Hashrate', metric: 'hashrate', format: formatHashrate }]
const samples = (from, count, step = 2 * MINUTE) =>
  Array.from({ length: count }, (_, i) => ({ time: new Date(from + i * step).toISOString(), hashrate: 1000 }))
const curve = (container) => container.querySelector('.recharts-line-curve').getAttribute('d')
const lineEnd = (container) => Number(curve(container).split(/[ML,]/).at(-2))

describe('MetricChart time axis', () => {
  const data = samples(Date.UTC(2025, 0, 1), 10)

  it('leaves the end of the given domain empty', () => {
    const domain = [Date.UTC(2025, 0, 1), Date.UTC(2025, 0, 1, 1)]
    const full = render(<MetricChart data={data} series={series} height={300} />)
    const fullEnd = lineEnd(full.container)
    full.unmount()
    const { container } = render(<MetricChart data={data} series={series} domain={domain} height={300} />)
    expect(lineEnd(container)).toBeLessThan(fullEnd / 2)
  })

  it('covers the selected range inside the provider', () => {
    const recent = samples(Date.now() - 24 * HOUR, 60)
    const { container } = render(
      <TimeRangeProvider>
        <MetricChart data={recent} series={series} height={300} />
      </TimeRangeProvider>,
    )
    expect(lineEnd(container)).toBeLessThan(150)
  })

  it('draws straight segments', () => {
    const { container } = render(<MetricChart data={data} series={series} height={300} />)
    expect(curve(container)).not.toContain('C')
  })

  it('averages a long series, says so and keeps its gap', () => {
    const start = Date.UTC(2025, 0, 1)
    const long = [...samples(start, 300), ...samples(start + 15 * HOUR, 270)]
    const { container } = render(<MetricChart data={long} series={series} height={300} />)
    expect(screen.getByText(/Each point is an average per 10 minutes\. The band shows/)).toBeInTheDocument()
    expect(curve(container).match(/M/g)).toHaveLength(2)
  })

  it('says so when there is nothing to draw', () => {
    render(<MetricChart data={[{ time: '2025-01-01T00:00:00Z', hashrate: null }]} series={series} height={300} />)
    expect(screen.getByText('No data in this range')).toBeInTheDocument()
  })

  it('has no legend for one series and dashes a second line of one metric', () => {
    const one = render(<MetricChart data={data} series={series} height={300} />)
    expect(screen.queryByText('Hashrate')).not.toBeInTheDocument()
    one.unmount()
    const two = [...series, { key: 'avg', name: '24h', metric: 'hashrate', format: formatHashrate }]
    render(<MetricChart data={data.map((d) => ({ ...d, avg: 900 }))} series={two} height={300} />)
    const swatch = (name) => screen.getByText(name).querySelector('line')
    expect(swatch('Hashrate')).not.toHaveAttribute('stroke-dasharray')
    expect(swatch('24h')).toHaveAttribute('stroke-dasharray')
  })

  it('labels the expected and limit lines', () => {
    render(<MetricChart data={data} series={series} expected={1200} height={300} />)
    expect(screen.getByText(/Dotted line: expected 1.20 TH\/s/)).toBeInTheDocument()
    const temps = [{ key: 't', name: 'Temperature', metric: 'temperature', format: formatTemp }]
    render(<MetricChart data={data.map((d) => ({ ...d, t: 55 }))} series={temps} limit={80} height={300} />)
    expect(screen.getByText('Limit 80 °C')).toBeInTheDocument()
  })
})

describe('averaging', () => {
  const row = (minute, v) => ({ __x: minute * MINUTE, v })

  it('keeps the lowest and highest value and never joins across a missing one', () => {
    const rows = [row(0, 1), row(2, 3), row(4, null), row(6, 5)]
    const out = averageRows(rows, ['v'], 10 * MINUTE)
    expect(out.map((r) => r.v)).toEqual([2, null, 5])
    expect([out[0].v_min, out[0].v_max]).toEqual([1, 3])
  })

  it('keeps the last value of a running total', () => {
    expect(averageRows([row(0, 1), row(2, 3)], ['v'], 10 * MINUTE, ['v'])).toEqual([{ __x: MINUTE, v: 3 }])
  })

  it('picks a round step and names it', () => {
    expect(averageStep(24 * HOUR)).toBe(10 * MINUTE)
    expect([10, 60, 120].map((m) => periodLabel(m * MINUTE))).toEqual(['10 minutes', 'hour', '2 hours'])
  })
})

describe('padExtent', () => {
  it('shows at least 10% around hashrate, power and temperature', () => {
    expect(padExtent(96000, 102000, 'hashrate')).toEqual([89100, 108900])
    expect(padExtent(0, 100, 'power')).toEqual([0, 100])
    expect(padExtent(96, 102, 'shares')).toEqual([96, 102])
  })
})

describe('ChartFrame', () => {
  it('shows the value and the empty state', () => {
    render(<MemoryRouter><ChartFrame title="Hashrate" value="107 TH/s" empty /></MemoryRouter>)
    expect(screen.getByText('107 TH/s')).toBeInTheDocument()
    expect(screen.getByText('No data in this range')).toBeInTheDocument()
  })
})

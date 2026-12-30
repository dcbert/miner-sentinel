import { render, screen } from '@testing-library/react'
import { cloneElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { formatHashrate, formatTemp } from '@/lib/formatters'
import MetricChart from '../MetricChart'

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => cloneElement(children, { width: 600, height: 300 }),
  }
})

const start = Date.UTC(2025, 0, 1)
const data = Array.from({ length: 12 }, (_, i) => ({
  time: new Date(start + i * 5 * 60000).toISOString(),
  hashrate: 1234 + i * 31.3,
  temp: 50 + i * 0.37,
}))

const series = [
  { key: 'hashrate', name: 'Hashrate', metric: 'hashrate', type: 'area', format: formatHashrate },
  { key: 'temp', name: 'Temperature', metric: 'temperature', axis: 'right', format: formatTemp },
]

describe('MetricChart', () => {
  it('shows the legend and round axis labels with units', () => {
    const { container } = render(<MetricChart data={data} series={series} height={300} />)
    expect(screen.getByText('Hashrate')).toBeInTheDocument()
    expect(screen.getByText('Temperature')).toBeInTheDocument()
    const [left, right] = [...container.querySelectorAll('.recharts-yAxis')].map((axis) =>
      [...axis.querySelectorAll('.recharts-cartesian-axis-tick-value')].map((t) => t.textContent),
    )
    expect(left.length).toBeGreaterThan(1)
    expect(left.length).toBeLessThanOrEqual(5)
    expect(right.length).toBeLessThanOrEqual(5)
    left.forEach((t) => expect(t).toMatch(/H\/s$/))
    right.forEach((t) => expect(t).toMatch(/^\d+\u00a0°C$/))
  })
})

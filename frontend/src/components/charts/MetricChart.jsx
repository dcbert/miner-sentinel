import { useId, useMemo } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { cn } from '@/lib/utils'
import { getChartTimeAxisConfig } from '@/lib/timeRange'
import ChartTooltip, { ChartLegend } from './ChartTooltip'
import { MARKER_COLOR, METRIC_COLORS } from './chartColors'
import { axisWidth, breakGaps, niceTicks, noWrap } from './chartUtils'

const TICK = { fill: 'var(--muted-foreground)', fontSize: 12 }
const SIDES = ['left', 'right']

/**
 * The one chart for the app: fixed metric colours, a light horizontal grid, Y axes with
 * at most 5 round ticks, legend at the top right, shared tooltip, gaps not joined.
 *
 * series: { key, name, metric, format, tickFormat?, axis?: 'left'|'right', type?: 'area'|'line'|'bar', dashed?, step? }
 * `format` is the formatter from lib/formatters.js; it labels the tooltip and, unless
 * `tickFormat` is set, the axis.
 */
export default function MetricChart({
  data,
  series,
  xKey = 'time',
  xKind = 'time',
  rangeHours = 24,
  markers = [],
  height,
  className,
}) {
  const uid = useId().replace(/:/g, '')
  const timeAxis = getChartTimeAxisConfig(rangeHours)

  const specs = useMemo(
    () => series.map((s) => ({ axis: 'left', type: 'line', ...s, color: METRIC_COLORS[s.metric] })),
    [series],
  )
  const rows = useMemo(() => (xKind === 'time' ? breakGaps(data, xKey) : data || []), [data, xKey, xKind])

  const axes = SIDES.map((side) => {
    const own = specs.filter((s) => s.axis === side)
    if (own.length === 0) return null
    const values = rows.flatMap((r) => own.map((s) => Number(r[s.key]))).filter(Number.isFinite)
    let min = values.length ? Math.min(...values) : 0
    let max = values.length ? Math.max(...values) : 1
    if (own.some((s) => s.type === 'bar')) min = Math.min(min, 0)
    const { ticks, domain } = niceTicks(min, max)
    const format = own[0].tickFormat || own[0].format
    return { side, ticks, domain, format, width: axisWidth(ticks, format) }
  }).filter(Boolean)

  const formatLabel = xKind === 'time' ? timeAxis.tooltip : (v) => v
  const gradientId = (key) => `${uid}-${key}`

  return (
    <div
      className={cn('flex flex-col', height == null && 'h-full', className)}
      style={height == null ? undefined : { height }}
    >
      <ChartLegend items={specs} hasMarkers={markers.length > 0} />
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 12, right: 4, bottom: 8, left: 0 }}>
            <defs>
              {specs.filter((s) => s.type === 'area').map((s) => (
                <linearGradient key={s.key} id={gradientId(s.key)} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={s.color} stopOpacity={0.25} />
                  <stop offset="95%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey={xKey}
              tick={TICK}
              axisLine={false}
              tickLine={false}
              {...(xKind === 'time'
                ? { tickFormatter: timeAxis.tick, minTickGap: timeAxis.minTickGap, interval: timeAxis.interval }
                : {})}
            />
            {axes.map((a) => (
              <YAxis
                key={a.side}
                yAxisId={a.side}
                orientation={a.side}
                ticks={a.ticks}
                domain={a.domain}
                tickFormatter={(v) => noWrap(a.format(v))}
                width={a.width}
                tick={TICK}
                axisLine={false}
                tickLine={false}
              />
            ))}
            <Tooltip
              content={<ChartTooltip series={specs} formatLabel={formatLabel} markers={markers} />}
              cursor={{ stroke: 'var(--border)' }}
            />
            {markers.map((m) => (
              <ReferenceLine
                key={m.id}
                x={m.x}
                yAxisId={axes[0]?.side}
                stroke={MARKER_COLOR}
                strokeDasharray="3 3"
                strokeOpacity={0.8}
              />
            ))}
            {specs.map((s) => {
              const common = { yAxisId: s.axis, dataKey: s.key, name: s.name, isAnimationActive: false }
              if (s.type === 'bar') {
                return <Bar key={s.key} {...common} fill={s.color} radius={[4, 4, 0, 0]} />
              }
              const line = {
                ...common,
                type: s.step ? 'stepAfter' : 'monotone',
                stroke: s.color,
                strokeWidth: 2,
                strokeDasharray: s.dashed ? '5 4' : undefined,
                dot: false,
                connectNulls: false,
              }
              return s.type === 'area' ? (
                <Area key={s.key} {...line} fill={`url(#${gradientId(s.key)})`} />
              ) : (
                <Line key={s.key} {...line} />
              )
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

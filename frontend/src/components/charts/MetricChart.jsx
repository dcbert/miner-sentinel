import { useId, useMemo, useState } from 'react'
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
import { MAX_POINTS, averageRows, averageStep, bucketPeriod, periodLabel } from '@/lib/chartBuckets'
import { useTimeRange } from '@/lib/TimeRangeContext'
import { getChartTimeAxisConfig, getTimeTicks, isWholeDay, parseChartTime } from '@/lib/timeRange'
import ChartTooltip, { ChartLegend } from './ChartTooltip'
import { MARKER_COLOR, METRIC_COLORS } from './chartColors'
import { axisWidth, breakGaps, niceTicks, noWrap, padExtent } from './chartUtils'

const TICK = { fill: 'var(--muted-foreground)', fontSize: 12 }
const SIDES = ['left', 'right']
const HOUR = 3600000
const DAY = 24 * HOUR
const X_LABEL_PX = 64
const REFERENCES = {
  expected: { name: 'Expected', metric: 'hashrate', stroke: 'var(--muted-foreground)', dash: '2 4' },
  limit: { name: 'Limit', metric: 'temperature', stroke: 'var(--status-critical)', dash: '6 4' },
}

// Charts also render without the provider; there the data alone sets the time axis
function useSelectedRange() {
  try {
    return useTimeRange().range
  } catch {
    return null
  }
}

function isolatedDot(rows, series) {
  const empty = (i) => rows[i]?.[series.key] == null
  return function dot({ cx, cy, index }) {
    const lone = !empty(index) && empty(index - 1) && empty(index + 1)
    return lone ? <circle key={index} cx={cx} cy={cy} r={2} fill={series.color} /> : <g key={index} />
  }
}

/** Rows on a numeric time axis: sorted, gaps broken, averaged when there are too many. */
function timeRows(data, xKey, specs, bucketHours) {
  const sorted = (data || [])
    .map((row) => ({ row, t: parseChartTime(row[xKey])?.getTime() }))
    .filter(({ t }) => t != null)
    .sort((a, b) => a.t - b.t)
    .map(({ row }) => row)
  const daily = sorted.length > 0 && sorted.every((r) => isWholeDay(r[xKey]))
  const known = bucketPeriod(bucketHours) ? bucketHours * HOUR : daily ? DAY : null
  // A single missing bucket is already a gap
  const broken = known ? breakGaps(sorted, xKey, 1.5, known) : breakGaps(sorted, xKey)
  const given = new Set(sorted)
  // A day is shown as that date in every time zone, not at its UTC midnight
  const at = (row) => parseChartTime(daily ? row[xKey].slice(0, 10) : row[xKey]).getTime()
  const rows = broken.map((row, i) =>
    // A gap marker sits in the middle of its gap
    ({ ...row, __x: given.has(row) ? at(row) : (at(broken[i - 1]) + at(broken[i + 1])) / 2 }),
  )
  if (sorted.length <= MAX_POINTS) return { rows, daily, step: null }
  const step = averageStep(at(sorted[sorted.length - 1]) - at(sorted[0]))
  const keys = specs.map((s) => s.key)
  const counters = specs.filter((s) => s.metric === 'shares').map((s) => s.key)
  const averaged = averageRows(rows, keys, step, counters)
  return averaged.length < rows.length ? { rows: averaged, daily, step } : { rows, daily, step: null }
}

/**
 * The one chart for the app: fixed metric colours, a light horizontal grid, Y axes with
 * at most 5 round ticks, legend at the top right, shared tooltip, gaps not joined.
 *
 * series: { key, name, metric, format, tickFormat?, axis?: 'left'|'right', type?: 'area'|'line'|'bar', dashed?, step? }
 * `format` is the formatter from lib/formatters.js; it labels the tooltip and, unless
 * `tickFormat` is set, the axis. A second series of one metric is dashed.
 *
 * The time axis covers the selected range, or `domain` ([from, to]) when given.
 * `expected` and `limit` draw a labelled reference line on the axis of the hashrate or
 * temperature series.
 *
 * `bucketHours`: the rows are one per bucket of that size. Rows with `<key>_min` and
 * `<key>_max` get a band around the line.
 */
export default function MetricChart({
  data,
  series,
  xKey = 'time',
  xKind = 'time',
  rangeHours,
  domain,
  expected,
  limit,
  markers = [],
  height,
  className,
  bucketHours,
}) {
  const uid = useId().replace(/:/g, '')
  const range = useSelectedRange()
  const [width, setWidth] = useState(600)
  const isTime = xKind === 'time'

  const specs = useMemo(
    () =>
      series.map((s, i) => ({
        axis: 'left',
        type: 'line',
        dashed: series.slice(0, i).some((other) => other.metric === s.metric),
        ...s,
        color: METRIC_COLORS[s.metric],
      })),
    [series],
  )
  const prepared = useMemo(
    () => (isTime ? timeRows(data, xKey, specs, bucketHours) : { rows: data || [], daily: false, step: null }),
    [data, xKey, specs, isTime, bucketHours],
  )
  const { rows, daily } = prepared
  const banded = specs.filter((s) => rows.some((r) => r[`${s.key}_min`] != null))
  const hasData = rows.some((r) => specs.some((s) => r[s.key] != null))

  const references = Object.entries({ expected, limit })
    .filter(([, value]) => value != null && Number.isFinite(Number(value)))
    .map(([kind, value]) => {
      const spec = specs.find((s) => s.metric === REFERENCES[kind].metric) || specs[0]
      return { ...REFERENCES[kind], kind, value: Number(value), axis: spec.axis, format: spec.tickFormat || spec.format }
    })

  const expectedLine = references.find((r) => r.kind === 'expected')

  const axes = SIDES.map((side) => {
    const own = specs.filter((s) => s.axis === side)
    if (own.length === 0) return null
    const values = rows
      .flatMap((r) => own.flatMap((s) => [r[s.key], r[`${s.key}_min`], r[`${s.key}_max`]]))
      .filter((v) => v != null)
      .map(Number)
      .filter(Number.isFinite)
    let [min, max] = values.length
      ? padExtent(Math.min(...values), Math.max(...values), own[0].metric)
      : [0, 1]
    const lines = references.filter((r) => r.axis === side).map((r) => r.value)
    min = Math.min(min, ...lines)
    max = Math.max(max, ...lines)
    if (own.some((s) => s.type === 'bar')) min = Math.min(min, 0)
    const { ticks, domain: yDomain } = niceTicks(min, max)
    const format = own[0].tickFormat || own[0].format
    return { side, ticks, domain: yDomain, format, width: axisWidth(ticks, format) }
  }).filter(Boolean)

  let from = 0
  let to = 0
  if (isTime && rows.length > 0) {
    const hours = rangeHours ?? range?.hours
    let selected = domain
    if (!selected && range) {
      selected =
        range.mode === 'custom' && hours === range.hours
          ? [range.from, range.to]
          : [Date.now() - hours * HOUR, Date.now()]
    }
    const [start, end] = (selected || []).map((v) => parseChartTime(v)?.getTime())
    from = Math.min(rows[0].__x, start ?? Infinity)
    to = Math.max(rows[rows.length - 1].__x, end ?? -Infinity)
  }
  const timeAxis = getChartTimeAxisConfig((to - from) / HOUR || rangeHours)
  const plotWidth = width - axes.reduce((sum, a) => sum + a.width, 0)
  // A label is centred on its tick; one too close to an edge without a Y axis would be cut off
  const edge = plotWidth > 0 ? ((to - from) * 28) / plotWidth : 0
  const hasRight = axes.some((a) => a.side === 'right')
  const xTicks = isTime
    ? getTimeTicks(from, to, Math.max(2, Math.floor(plotWidth / X_LABEL_PX)), daily || undefined).filter((t) => hasRight || t <= to - edge)
    : undefined

  const dayLabel = (v) =>
    new Date(v).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const formatLabel = !isTime ? (v) => v : daily || bucketHours === 24 ? dayLabel : timeAxis.tooltip
  const formatXTick = (t) => {
    const midnight = new Date(t).getHours() === 0 && new Date(t).getMinutes() === 0
    // Past one day a bare 0:00 does not say which day starts there
    if (midnight && to - from > 25 * HOUR && to - from <= 48 * HOUR) {
      return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    }
    return daily ? getChartTimeAxisConfig(DAY).tick(t) : timeAxis.tick(t)
  }

  const nearest = (value) => {
    const t = parseChartTime(value)?.getTime()
    if (t == null) return null
    return rows
      .filter((r) => specs.some((s) => r[s.key] != null))
      .reduce((best, r) => (best == null || Math.abs(r.__x - t) < Math.abs(best - t) ? r.__x : best), null)
  }
  const placed = isTime
    ? markers.map((m) => ({ ...m, x: nearest(m.x) })).filter((m) => m.x != null)
    : markers

  const period = prepared.step ? periodLabel(prepared.step) : bucketPeriod(bucketHours)
  const counts = specs.every((s) => s.metric === 'shares')
  const note = period ? `${counts ? 'Last value' : 'Average'} per ${period}` : null
  const gradientId = (key) => `${uid}-${key}`
  const style = height == null ? undefined : { height }
  const sizing = cn('flex flex-col', height == null && 'h-full', className)

  if (!hasData) {
    return (
      <div className={cn(sizing, 'items-center justify-center text-sm text-muted-foreground')} style={style}>
        No data in this range
      </div>
    )
  }

  return (
    <div className={cn(sizing, 'touch-pan-y')} style={style}>
      <ChartLegend items={specs} hasMarkers={placed.length > 0} />
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
          <ComposedChart data={rows} margin={{ top: references.length ? 20 : 12, right: 4, bottom: 8, left: 0 }}>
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
              dataKey={isTime ? '__x' : xKey}
              tick={TICK}
              axisLine={false}
              tickLine={false}
              {...(isTime
                ? {
                    type: 'number',
                    domain: [from, to],
                    ticks: xTicks,
                    interval: 0,
                    tickFormatter: (t) => noWrap(formatXTick(t)),
                  }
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
              content={<ChartTooltip series={specs} formatLabel={formatLabel} markers={placed} note={note} />}
              cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            />
            {placed.map((m) => (
              <ReferenceLine
                key={m.id}
                x={m.x}
                yAxisId={axes[0]?.side}
                stroke={MARKER_COLOR}
                strokeDasharray="3 3"
                strokeOpacity={0.8}
              />
            ))}
            {banded.map((s) => (
              <Area
                key={`${s.key}-band`}
                className="metric-band"
                yAxisId={s.axis}
                dataKey={(r) => (r[`${s.key}_min`] == null ? null : [r[`${s.key}_min`], r[`${s.key}_max`]])}
                type="linear"
                stroke="none"
                fill={s.color}
                fillOpacity={0.15}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
            {specs.map((s) => {
              const common = { yAxisId: s.axis, dataKey: s.key, name: s.name, isAnimationActive: false }
              if (s.type === 'bar') {
                return <Bar key={s.key} {...common} fill={s.color} radius={[4, 4, 0, 0]} />
              }
              const line = {
                ...common,
                type: s.step ? 'stepAfter' : 'linear',
                stroke: s.color,
                strokeWidth: 2,
                strokeDasharray: s.dashed ? '5 4' : undefined,
                // A lone point between two gaps has no line to show it
                dot: isTime ? isolatedDot(rows, s) : false,
                connectNulls: false,
              }
              return s.type === 'area' && !banded.includes(s) ? (
                <Area key={s.key} {...line} fill={`url(#${gradientId(s.key)})`} />
              ) : (
                <Line key={s.key} {...line} />
              )
            })}
            {references.map((r) => (
              <ReferenceLine
                key={r.kind}
                className={`metric-${r.kind}`}
                y={r.value}
                yAxisId={r.axis}
                stroke={r.stroke}
                strokeDasharray={r.dash}
                // The hashrate runs along its expected value, so that name goes under the chart
                label={
                  r.kind === 'limit' && {
                    value: `${r.name} ${r.format(r.value)}`,
                    position: r.axis === 'right' ? 'insideBottomRight' : 'insideBottomLeft',
                    fill: 'var(--muted-foreground)',
                    fontSize: 12,
                  }
                }
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {(period || expectedLine) && (
        <p className="mt-1 text-xs text-muted-foreground">
          {[
            expectedLine && `Dotted line: expected ${expectedLine.format(expectedLine.value)}.`,
            period && (counts ? `Each point is the last value per ${period}.` : `Each point is an average per ${period}.`),
            period && banded.length > 0 && 'The band shows the lowest and highest value.',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
    </div>
  )
}

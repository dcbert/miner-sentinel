import { MARKER_COLOR } from './chartColors'

export default function ChartTooltip({ active, payload, label, series, formatLabel, markers = [] }) {
  if (!active || !payload?.length) return null
  const rows = payload
    .map((entry) => ({ entry, spec: series.find((s) => s.key === entry.dataKey) }))
    .filter(({ entry, spec }) => spec && entry.value != null && Number.isFinite(Number(entry.value)))
  if (rows.length === 0) return null
  const near = markers.filter((m) => m.x === label)

  return (
    <div className="rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg">
      <div className="mb-2 text-xs text-muted-foreground">{formatLabel(label)}</div>
      <div className="space-y-1">
        {rows.map(({ entry, spec }) => (
          <div key={spec.key} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: spec.color }} />
              {spec.name}
            </span>
            <span className="text-sm font-semibold tabular-metrics">{spec.format(entry.value)}</span>
          </div>
        ))}
      </div>
      {near.length > 0 && (
        <div className="mt-2 border-t pt-2 text-xs text-status-warning-fg">
          {near.map((m) => m.label).join(', ')}
        </div>
      )}
    </div>
  )
}

export function ChartLegend({ items, hasMarkers }) {
  if (items.length === 0 && !hasMarkers) return null
  return (
    <div className="mb-1 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((s) => (
        <span key={s.key} className="flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 rounded"
            style={{
              backgroundColor: s.dashed ? 'transparent' : s.color,
              borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
            }}
          />
          {s.name}
        </span>
      ))}
      {hasMarkers && (
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-0.5" style={{ backgroundColor: MARKER_COLOR }} />
          Incidents
        </span>
      )}
    </div>
  )
}

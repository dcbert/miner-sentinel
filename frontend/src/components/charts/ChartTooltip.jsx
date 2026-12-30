import { MARKER_COLOR } from './chartColors'

function Swatch({ color, dashed }) {
  return (
    <svg width="16" height="4" viewBox="0 0 16 4" aria-hidden="true" className="shrink-0">
      <line x1="0" y1="2" x2="16" y2="2" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '5 3' : undefined} />
    </svg>
  )
}

export default function ChartTooltip({ active, payload, label, series, formatLabel, markers = [], note }) {
  if (!active || !payload?.length) return null
  const rows = payload
    .map((entry) => ({ entry, spec: series.find((s) => s.key === entry.dataKey) }))
    .filter(({ entry, spec }) => spec && entry.value != null && Number.isFinite(Number(entry.value)))
  if (rows.length === 0) return null
  const near = markers.filter((m) => m.x === label)

  return (
    <div className="rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg">
      <div className="text-xs font-medium">{formatLabel(label)}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
      <div className="mt-2 space-y-1">
        {rows.map(({ entry, spec }) => (
          <div key={spec.key} className="flex items-start justify-between gap-4">
            <span className="flex h-5 items-center gap-2 text-xs text-muted-foreground">
              <Swatch color={spec.color} dashed={spec.dashed} />
              {spec.name}
            </span>
            <span className="text-right text-sm font-semibold tabular-metrics">
              {spec.format(entry.value)}
              {entry.payload?.[`${spec.key}_min`] != null && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {spec.format(entry.payload[`${spec.key}_min`])} to {spec.format(entry.payload[`${spec.key}_max`])}
                </span>
              )}
            </span>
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
  if (items.length < 2 && !hasMarkers) return null
  return (
    <div className="mb-1 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((s) => (
        <span key={s.key} className="flex items-center gap-1.5">
          <Swatch color={s.color} dashed={s.dashed} />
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

import { cn } from '@/lib/utils'

/**
 * Key numbers without boxes: value first, a short note below.
 *
 * @param {{label: string, value: React.ReactNode, note?: React.ReactNode, tone?: string}[]} items
 *   `label` names the value for screen readers and is shown only with `showLabels`
 */
export default function StatLine({ items, showLabels = false, className }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap', className)}>
      {items.map(({ label, value, note, tone }) => (
        <div key={label} className="flex min-w-0 flex-col">
          <dt className={showLabels ? 'text-xs text-muted-foreground' : 'sr-only'}>{label}</dt>
          <dd className={cn('text-xl font-semibold tabular-metrics', tone)}>{value}</dd>
          {note && <dd className="text-sm text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  )
}

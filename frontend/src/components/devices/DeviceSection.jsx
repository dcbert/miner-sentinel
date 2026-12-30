import Panel from '@/components/layout/Panel'
import { cn } from '@/lib/utils'

const hasValue = (value) => value !== null && value !== undefined && value !== false && value !== ''

/**
 * A heading with a plain definition list. Rows without a value are left out,
 * and so is a section without rows.
 *
 * @param {{label: React.ReactNode, key?: string, value: React.ReactNode, mono?: boolean}[]} rows
 */
export default function DeviceSection({ title, rows, greyed, children, className, listClassName }) {
  const shown = rows.filter((row) => hasValue(row.value))
  if (shown.length === 0 && !children) return null
  return (
    <Panel className={className}>
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      {children}
      <dl className={listClassName}>
        {shown.map(({ label, key, value, mono }) => (
          <div key={key || label} className="flex items-baseline justify-between gap-4 border-b py-2 text-sm last:border-0">
            <dt className="max-w-[55%] shrink-0 break-words text-muted-foreground">{label}</dt>
            <dd className={cn('min-w-0 break-words text-right tabular-metrics', mono && 'break-all font-mono', greyed && 'text-muted-foreground')}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

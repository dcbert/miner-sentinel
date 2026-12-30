import Panel from '@/components/layout/Panel'
import { getToneStyles, severityTone } from '@/lib/activity'
import { formatRelativeTime } from '@/lib/formatters'
import { cn, touchTarget } from '@/lib/utils'
import { Link } from 'react-router-dom'

const MAX_ROWS = 5
const LINK = 'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'

const SEVERITY_WORD = { critical: 'Critical', warn: 'Warning' }

export default function NeedsAttention({ rows, failed = false, className }) {
  if (rows.length === 0) {
    return (
      <Panel className={className}>
        <h2 className="text-base font-semibold">Needs attention</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {failed ? 'Could not load the open alerts.' : 'Nothing needs attention.'}
        </p>
      </Panel>
    )
  }
  const hidden = rows.length - MAX_ROWS
  return (
    <Panel aria-labelledby="attention-heading" className={className}>
      <div className="flex items-baseline justify-between gap-3 border-b pb-2">
        <h2 id="attention-heading" className="text-base font-semibold">
          Needs attention ({rows.length})
        </h2>
        <Link to="/activity" className={cn(LINK, touchTarget, 'text-sm text-muted-foreground')}>
          Open Activity
        </Link>
      </div>
      {failed && <p className="pt-2 text-sm text-muted-foreground">Could not load the open alerts.</p>}
      <ul className="divide-y">
        {rows.slice(0, MAX_ROWS).map((row) => (
          <li key={row.key} className="flex min-h-11 items-start gap-3 py-3 text-sm">
            <span
              className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', getToneStyles(severityTone(row.severity)).dot)}
              role="img"
              aria-label={SEVERITY_WORD[row.severity] || 'Notice'}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {row.name && (
                <Link to={row.path} className={cn(LINK, 'truncate font-medium')}>
                  {row.name}
                </Link>
              )}
              <span className="min-w-0 break-words">{row.text}</span>
            </div>
            {row.at && (
              <time dateTime={row.at} className="shrink-0 pt-0.5 text-xs text-muted-foreground">
                {formatRelativeTime(row.at)}
              </time>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="border-t pt-2 text-sm">
          <Link to="/activity" className={cn(LINK, touchTarget, 'text-muted-foreground')}>
            {hidden} more in Activity
          </Link>
        </p>
      )}
    </Panel>
  )
}

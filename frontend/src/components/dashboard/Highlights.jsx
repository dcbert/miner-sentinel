import Panel from '@/components/layout/Panel'
import { formatRelativeTime } from '@/lib/formatters'
import { touchTarget } from '@/lib/utils'
import { Link } from 'react-router-dom'

const LINK =
  'rounded-sm outline-none underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring'

/** Latest records and recoveries, and available firmware updates. */
export default function Highlights({ events, firmwareUpdates, className }) {
  return (
    <Panel aria-labelledby="highlights-heading" className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="highlights-heading" className="text-base font-semibold">Highlights</h2>
        <Link to="/activity?filter=highlights" className={`${LINK} ${touchTarget} text-sm text-muted-foreground`}>All highlights</Link>
      </div>
      {firmwareUpdates > 0 && (
        <p className="mt-3 text-sm">
          {firmwareUpdates} firmware {firmwareUpdates === 1 ? 'update' : 'updates'} available.{' '}
          <Link to="/mining" className={`${LINK} text-muted-foreground`}>See the miners</Link>
        </p>
      )}
      {events.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">New records, found blocks and recoveries show here.</p>
      ) : (
        <ul className="mt-2 divide-y text-sm">
          {events.map((event) => (
            <li key={event.id} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="min-w-0 break-words">{event.message.replace(/\.$/, '')}</span>
              <time dateTime={event.created_at} className="shrink-0 text-xs text-muted-foreground">
                {formatRelativeTime(event.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

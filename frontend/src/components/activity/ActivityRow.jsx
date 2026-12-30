import { Button } from '@/components/ui/button'
import {
  describeEvent,
  eventDetails,
  eventDevicePath,
  isProblemEvent,
  severityTone,
} from '@/lib/activity'
import { formatDateTime, formatTime } from '@/lib/formatters'
import { cn, touchTarget } from '@/lib/utils'
import { Loader2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'

const DOTS = {
  critical: { word: 'Critical', fill: 'bg-status-critical', ring: 'border-status-critical' },
  warn: { word: 'Warning', fill: 'bg-status-warning', ring: 'border-status-warning' },
  success: { word: 'Good news', fill: 'bg-status-online', ring: 'border-status-online' },
  other: { word: 'Info', fill: 'bg-status-unknown', ring: 'border-status-unknown' },
}

const ACTION_CLASS = 'h-11 px-3 sm:h-8'

/** One event. A closed problem has a hollow dot and no actions. */
export default function ActivityRow({ event, acting, onSnooze, onDone }) {
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const { before, name, after } = describeEvent(event)
  const details = eventDetails(event)
  const problem = isProblemEvent(event)
  const open = problem && event.is_open
  const closed = problem && !event.is_open
  const dot = DOTS[severityTone(event.severity, event.event_type)] || DOTS.other
  const meaning = closed ? `${dot.word}, closed` : dot.word

  return (
    <li className="flex min-h-12 flex-wrap items-center gap-x-3 border-b border-border py-1.5">
      <span
        role="img"
        aria-label={meaning}
        title={meaning}
        className={cn('h-2 w-2 shrink-0 rounded-full', closed ? cn('border-2', dot.ring) : dot.fill)}
      />
      <p className="min-w-0 flex-1 break-words text-sm">
        {before}
        {name && (
          <Link to={eventDevicePath(event)} className={cn('font-medium underline-offset-4 hover:underline', touchTarget)}>
            {name}
          </Link>
        )}
        {after}
        {open && event.is_muted && (
          <span className="text-muted-foreground"> · Snoozed until {formatTime(event.muted_until)}</span>
        )}
      </p>
      {(open || details.length > 0) && (
        <div className="relative order-last flex basis-full gap-1 pl-2 sm:order-none sm:basis-auto sm:pl-0">
          {details.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className={cn(ACTION_CLASS, 'text-muted-foreground')}
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={() => setExpanded((value) => !value)}
            >
              Details
            </Button>
          )}
          {open && (
            <>
              <Button
                variant="ghost"
                size="sm"
                className={ACTION_CLASS}
                disabled={Boolean(acting)}
                onClick={onSnooze}
              >
                {acting === 'snooze' && <Loader2 aria-hidden className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Snooze 1h
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={ACTION_CLASS}
                disabled={Boolean(acting)}
                onClick={onDone}
              >
                {acting === 'acknowledge' && <Loader2 aria-hidden className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Done
              </Button>
            </>
          )}
        </div>
      )}
      <time
        dateTime={event.created_at}
        title={formatDateTime(event.created_at)}
        className="tabular-metrics shrink-0 text-right text-xs text-muted-foreground sm:w-16"
      >
        {formatTime(event.created_at)}
      </time>
      {expanded && (
        <dl id={detailsId} className="order-last basis-full space-y-1 py-1 pl-5 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  )
}

import Panel from '@/components/layout/Panel'
import ActivityRow from '@/components/activity/ActivityRow'
import { Skeleton } from '@/components/ui/skeleton'
import { groupByDay, sortBySeverity } from '@/lib/activity'

/** Events under day headings. `bySeverity` puts the worst problems of each day first. */
export default function ActivityTimeline({ events, bySeverity = false, acting, onSnooze, onDone }) {
  return (
    <div className="space-y-4">
      {groupByDay(events).map((day) => (
        <Panel key={day.label} aria-label={day.label} className="pb-2 sm:pb-3">
          <h2 className="border-b border-border pb-2 text-base font-semibold">{day.label}</h2>
          <ul>
            {(bySeverity ? sortBySeverity(day.events) : day.events).map((ev) => (
              <ActivityRow
                key={ev.id}
                event={ev}
                acting={acting?.id === ev.id ? acting.action : null}
                onSnooze={() => onSnooze(ev.id)}
                onDone={() => onDone(ev.id)}
              />
            ))}
          </ul>
        </Panel>
      ))}
    </div>
  )
}

export function ActivitySkeleton() {
  return (
    <div role="status" aria-label="Loading activity">
      <Skeleton className="mb-3 h-5 w-20" />
      {[72, 56, 64, 48].map((width) => (
        <div key={width} className="flex h-12 items-center gap-3 border-b border-border">
          <Skeleton className="h-2 w-2 rounded-full" />
          <Skeleton className="h-4" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  )
}

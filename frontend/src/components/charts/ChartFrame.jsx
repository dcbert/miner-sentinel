import EmptyState from '@/components/feedback/EmptyState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/**
 * Consistent chart shell: title, description, value, loading/empty, height.
 */
export default function ChartFrame({
  title,
  description,
  value,
  badge,
  legend,
  loading = false,
  empty = false,
  emptyTitle = 'No data in this range',
  emptyDescription = 'Choose a longer range, or wait for the next reading.',
  heightClass = 'h-[220px] sm:h-[260px] lg:h-[300px]',
  className,
  children,
}) {
  const aside = value != null || badge || legend
  return (
    <Card className={cn(className)}>
      {(title || description || aside) && (
        <CardHeader className="pb-2 sm:pb-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              {title && <CardTitle className="text-base font-semibold">{title}</CardTitle>}
              {description && <CardDescription className="mt-1 text-sm">{description}</CardDescription>}
            </div>
            {aside && (
              <div className="flex flex-wrap items-center gap-3">
                {legend}
                {badge}
                {value != null && <div className="text-xl font-semibold tabular-metrics">{value}</div>}
              </div>
            )}
          </div>
        </CardHeader>
      )}
      <CardContent>
        {loading ? (
          <Skeleton className={cn('w-full', heightClass)} role="status" aria-label="Loading chart" />
        ) : empty ? (
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            className={cn('border-0 bg-transparent py-8', heightClass)}
          />
        ) : (
          <div className={heightClass}>{children}</div>
        )}
      </CardContent>
    </Card>
  )
}

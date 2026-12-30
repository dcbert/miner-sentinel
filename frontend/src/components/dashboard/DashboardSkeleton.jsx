import { Skeleton } from '@/components/ui/skeleton'

export function FleetSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6 xl:grid-cols-5" aria-busy="true" aria-label="Loading miners">
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-32 first:col-span-2 lg:col-span-2 lg:first:col-span-3 lg:[&:nth-child(2)]:col-span-3 xl:col-span-1 xl:first:col-span-1 xl:[&:nth-child(2)]:col-span-1" />
      ))}
    </div>
  )
}

export function ChartsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading charts" className="h-full">
      <Skeleton className="h-full min-h-[320px] sm:min-h-[360px]" />
    </div>
  )
}

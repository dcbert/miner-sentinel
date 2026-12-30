import { cn } from '@/lib/utils'

/** A bordered block for one group of content. Never put a panel in a panel. */
export default function Panel({ as: Tag = 'section', className, ...props }) {
  return <Tag className={cn('min-w-0 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6', className)} {...props} />
}

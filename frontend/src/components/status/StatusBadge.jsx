import { cn } from '@/lib/utils'
import { STATUS_META } from '@/components/status/StatusIndicator'

const ALIASES = {
  ok: 'online',
  critical: 'offline',
  disabled: 'unknown',
}

/** Status as dot + word in the status tokens. Neutral facts use `<Badge variant="neutral">`. */
export default function StatusBadge({ status = 'online', children, pulse = false, className }) {
  const meta = STATUS_META[ALIASES[status] || status] || STATUS_META.unknown

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium',
        meta.text,
        className,
      )}
    >
      <span className={cn('h-2 w-2 shrink-0 rounded-full', meta.dot, pulse && 'animate-pulse')} aria-hidden />
      {children || meta.label}
    </span>
  )
}

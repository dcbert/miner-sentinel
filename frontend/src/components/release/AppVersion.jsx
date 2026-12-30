import { VERSION_LABEL } from '@/lib/release'
import { cn } from '@/lib/utils'

export default function AppVersion({ className }) {
  return (
    <span className={cn('text-xs tabular-nums text-muted-foreground', className)}>
      MinerSentinel {VERSION_LABEL}
    </span>
  )
}

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AlertTriangle, RefreshCw } from 'lucide-react'

/**
 * Recoverable error surface with optional retry.
 */
export default function ErrorState({
  title = 'Something went wrong',
  description = 'Could not load data. Check that the API is running and try again.',
  onRetry,
  className,
  icon: Icon = AlertTriangle,
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border px-6 py-12 text-center',
        className,
      )}
      role="alert"
    >
      <Icon className="mb-3 h-5 w-5 text-status-critical-fg" strokeWidth={1.75} aria-hidden />
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      )}
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" strokeWidth={1.75} aria-hidden />
          Retry
        </Button>
      )}
    </div>
  )
}

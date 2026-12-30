import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function Field({ id, label, error, hint, children, ...props }) {
  const note = error || hint
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children || (
        <Input id={id} aria-invalid={!!error} aria-describedby={note ? `${id}-note` : undefined} {...props} />
      )}
      {note && (
        <p
          id={`${id}-note`}
          role={error ? 'alert' : undefined}
          className={error ? 'text-sm text-status-critical-fg' : 'text-sm text-muted-foreground'}
        >
          {note}
        </p>
      )}
    </div>
  )
}

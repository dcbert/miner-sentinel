import { cn } from '@/lib/utils'

/** One setting or action in a divided list: name and hint on the left, the control on the right. */
export default function SettingRow({ label, hint, htmlFor, children, below, className, controlClassName, inline = false }) {
  const Name = htmlFor ? 'label' : 'p'
  return (
    <div className={cn('border-b py-3 last:border-0', className)}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div
          className={cn(
            'min-w-0 flex-1 basis-52',
            inline && 'sm:grid sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-center sm:gap-4',
          )}
        >
          <Name htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </Name>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn('flex flex-wrap items-center gap-2', controlClassName)}>{children}</div>
      </div>
      {below}
    </div>
  )
}

import Panel from '@/components/layout/Panel'
import { useId } from 'react'

/** A panel with a heading over a divided list. */
export default function Section({ title, description, actions, children }) {
  const id = useId()
  return (
    <Panel aria-labelledby={id}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b pb-3">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </Panel>
  )
}

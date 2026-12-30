import { cn } from '@/lib/utils'
import { segmentBase, segmentIdle, segmentSelected } from './segmentStyles'

/**
 * One choice out of a few, such as a filter or a view.
 * options: [{ value, label, count? }]
 */
export default function Segmented({ options, value, onChange, label, className }) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-1', className)}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(segmentBase, selected ? segmentSelected : segmentIdle)}
          >
            {option.label}
            {option.count != null && (
              <span className={cn('ml-1.5 tabular-nums', !selected && 'text-muted-foreground')}>{option.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

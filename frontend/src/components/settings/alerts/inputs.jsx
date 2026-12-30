import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { minutesToPolls, pollsToMinutes } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { useState } from 'react'

/** A small input inside a sentence. */
export function LimitInput({ className, ...props }) {
  return (
    <Input
      type="number"
      className={cn('tabular-metrics mx-1 my-0.5 inline-block h-11 w-16 px-2 align-middle text-foreground sm:my-0 sm:h-8 sm:w-20', className)}
      {...props}
    />
  )
}

// Rules store polls; the UI shows minutes using the poll interval
export function MinutesInput({ polls, intervalMinutes, minPolls, maxPolls, onPollsChange, ...props }) {
  const [draft, setDraft] = useState(null)
  const minutes = pollsToMinutes(polls, intervalMinutes)
  return (
    <LimitInput
      {...props}
      min={minPolls * intervalMinutes}
      max={maxPolls * intervalMinutes}
      step={intervalMinutes}
      value={draft ?? minutes}
      onChange={(e) => {
        setDraft(e.target.value)
        const value = parseFloat(e.target.value)
        if (Number.isFinite(value) && value > 0) {
          onPollsChange(minutesToPolls(value, intervalMinutes, { min: minPolls, max: maxPolls }))
        }
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** The switch is 24 px high; the invisible border around it makes the touch target 44 px. */
export function RowSwitch({ className, ...props }) {
  return <Switch className={cn('relative before:absolute before:-inset-x-1 before:-inset-y-3', className)} {...props} />
}

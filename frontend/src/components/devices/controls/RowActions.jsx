import { Button } from '@/components/ui/button'

export const TOUCH = 'h-11 sm:h-10'

export default function RowActions({ changed, onApply, onCancel, disabled, name }) {
  if (!changed) return null
  return (
    <>
      <Button variant="ghost" className={TOUCH} onClick={onCancel} aria-label={`Cancel ${name} change`}>
        Cancel
      </Button>
      <Button className={TOUCH} disabled={disabled} onClick={onApply} aria-label={`Apply ${name}`}>
        Apply
      </Button>
    </>
  )
}

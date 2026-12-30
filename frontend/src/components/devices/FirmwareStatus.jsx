import { hasFirmwareUpdate } from '@/lib/firmware'
import { ArrowUpCircle } from 'lucide-react'

export function UpdateMarker({ entry }) {
  if (!hasFirmwareUpdate(entry)) return null
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-xs text-status-warning-fg"
      title={`Firmware ${entry.latest_version} available`}
    >
      <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden />
      Update
    </span>
  )
}

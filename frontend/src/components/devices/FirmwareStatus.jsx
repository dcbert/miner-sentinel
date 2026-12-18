import StatusBadge from '@/components/status/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { describeFirmware, hasFirmwareUpdate } from '@/lib/firmware'

const TONE_STATUS = { ok: 'ok', warning: 'warning' }

export function UpdateMarker({ entry }) {
  if (!hasFirmwareUpdate(entry)) return null
  return (
    <span title={`Firmware ${entry.latest_version} available`}>
      <StatusBadge status="warning">Update</StatusBadge>
    </span>
  )
}

export default function FirmwareStatus({ entry }) {
  const info = describeFirmware(entry)
  if (!info) return null

  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:text-sm" data-testid="firmware-status">
      <span>
        Firmware <span className="font-mono text-foreground/85">{info.installed}</span>
      </span>
      <span aria-hidden>·</span>
      {TONE_STATUS[info.tone] ? (
        <StatusBadge status={TONE_STATUS[info.tone]}>{info.status}</StatusBadge>
      ) : (
        <Badge variant="neutral">{info.status}</Badge>
      )}
      {info.detail && <span>{info.detail}</span>}
      {hasFirmwareUpdate(entry) && entry.release_url && (
        <a
          href={entry.release_url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-foreground underline underline-offset-2"
        >
          Release notes
        </a>
      )}
    </p>
  )
}

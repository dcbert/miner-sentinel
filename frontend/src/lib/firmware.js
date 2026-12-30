import { MISSING, formatDate, formatDateTime } from '@/lib/formatters'

export const firmwareKey = (make, deviceId) => `${make}:${deviceId}`

export function indexFirmware(data) {
  const map = {}
  for (const entry of data?.devices || []) {
    map[firmwareKey(entry.make, entry.device_id)] = entry
  }
  return map
}

export const hasFirmwareUpdate = (entry) => entry?.state === 'update_available'

/** Plain-text summary of one firmware entry: { installed, status, tone, detail }. */
export function describeFirmware(entry) {
  if (!entry) return null
  const installed = entry.installed_version || MISSING
  const lastCheck = entry.checked_at ? ` Last check ${formatDateTime(entry.checked_at)}.` : ''
  const failed = entry.check_failed ? `Could not check for a newer release.${lastCheck}` : null
  switch (entry.state) {
    case 'up_to_date':
      return { installed, status: 'Up to date', tone: 'ok', detail: failed }
    case 'update_available':
      return {
        installed,
        status: `${entry.latest_version} available`,
        tone: 'warning',
        detail: [entry.published_at && `Released ${formatDate(entry.published_at)}.`, failed].filter(Boolean).join(' ') || null,
      }
    case 'no_feed':
      return { installed, status: 'No update feed', tone: 'neutral', detail: null }
    case 'disabled':
      return { installed, status: 'Update check is off', tone: 'neutral', detail: null }
    case 'check_failed':
      return { installed, status: 'Could not check', tone: 'neutral', detail: lastCheck.trim() || null }
    case 'pending':
      return { installed, status: 'Not checked yet', tone: 'neutral', detail: null }
    default:
      return {
        installed,
        status: entry.latest_version ? `Latest is ${entry.latest_version}` : 'Update status unknown',
        tone: 'neutral',
        detail: entry.latest_version ? 'The installed version cannot be compared.' : null,
      }
  }
}

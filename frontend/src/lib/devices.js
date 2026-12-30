/**
 * Helpers for unified multi-make device API.
 */

export const MAKE_LABELS = {
  bitaxe: 'Bitaxe',
  avalon: 'Avalon',
  nmaxe: 'NMAxe',
  nerdnos: 'NerdNOS',
  antminer: 'Antminer',
  whatsminer: 'Whatsminer',
  braiins: 'Braiins',
  goldshell: 'Goldshell',
  iceriver: 'IceRiver',
  other: 'Other',
}

/** Makes selectable when adding a device in Settings. */
export const SUPPORTED_MAKES = [
  { value: 'bitaxe', label: 'Bitaxe' },
  { value: 'avalon', label: 'Avalon' },
  { value: 'nmaxe', label: 'NMAxe / NMAxeGamma' },
  { value: 'nerdnos', label: 'NerdNOS' },
]

/** Firmware choices of a make, by the protocol MinerSentinel uses to read it. The first is the default. */
const FIRMWARES = {
  avalon: [
    { protocol: 'cgminer_tcp', label: 'Original (Canaan)' },
    { protocol: 'http_mujina', label: 'Mujina (ixOS)' },
  ],
}

export function firmwareOptions(make) {
  return FIRMWARES[make] || []
}

export function defaultProtocol(make) {
  return firmwareOptions(make)[0]?.protocol
}

/** Max age of last_seen_at to still count as online (≈ a few poll cycles). */
export const ONLINE_MAX_AGE_MS = 10 * 60 * 1000

/** After this, still enabled but data is stale (shown as Stale, not Online). */
export const STALE_MAX_AGE_MS = 60 * 60 * 1000

export function makeLabel(make) {
  return MAKE_LABELS[make] || (make ? make.charAt(0).toUpperCase() + make.slice(1) : 'Unknown')
}

/** Normalize paginated or bare list responses. */
export function unwrapList(data) {
  if (!data) return []
  if (Array.isArray(data)) return data
  if (Array.isArray(data.results)) return data.results
  return []
}

/**
 * Operational status for UI:
 * - online: enabled, recent successful poll
 * - stale: enabled, last seen aged but not failed
 * - offline: enabled but unreachable / error / never seen / very old
 * - inactive: collection disabled in registry
 * - unknown: missing device
 *
 * @param {object|null|undefined} device
 * @param {Date} [now]
 * @returns {'online'|'stale'|'offline'|'inactive'|'unknown'}
 */
export function getDeviceStatus(device, now = new Date()) {
  if (!device) return 'unknown'
  if (device.is_active === false) return 'inactive'
  if (device.error_message) return 'offline'
  if (!device.last_seen_at) return 'offline'
  const lastSeen = new Date(device.last_seen_at).getTime()
  if (!Number.isFinite(lastSeen)) return 'offline'
  const age = now.getTime() - lastSeen
  if (age <= ONLINE_MAX_AGE_MS) return 'online'
  if (age <= STALE_MAX_AGE_MS) return 'stale'
  return 'offline'
}

export function deviceStatusLabel(status) {
  const map = {
    online: 'Online',
    stale: 'Stale',
    offline: 'Offline',
    inactive: 'Disabled',
    unknown: 'Unknown',
  }
  return map[status] || 'Unknown'
}

/**
 * Whether a device is currently reachable (fresh last_seen, no error).
 *
 * `is_active` only means "enabled for collection". Reachability comes from the
 * collector: successful polls clear `error_message` and set `last_seen_at`.
 *
 * @param {object|null|undefined} device
 * @returns {boolean}
 */
export function isDeviceOnline(device) {
  return getDeviceStatus(device) === 'online'
}

/** Compact duration for "Offline 3h": 5m, 3h, 2d. */
export function formatDuration(ms) {
  const min = Math.max(1, Math.floor(ms / 60000))
  if (min < 60) return `${min}m`
  const hours = Math.floor(min / 60)
  if (hours < 48) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

/**
 * Availability facts shared by every screen that shows a device.
 * A disabled device is never offline: it is not polled, so it has no outage.
 *
 * @param {object|null|undefined} device
 * @param {Date} [now]
 * @returns {{
 *   isOffline: boolean,
 *   isDisabled: boolean,
 *   since: Date|null,
 *   duration: string|null,
 *   label: string|null,
 *   reason: string|null,
 * }} `since` is the last successful poll; `label` is "Offline 3h" (or "Offline" when never seen)
 */
export function getDeviceAvailability(device, now = new Date()) {
  const status = getDeviceStatus(device, now)
  const isOffline = status === 'offline'
  const isDisabled = status === 'inactive'
  const seen = device?.last_seen_at ? new Date(device.last_seen_at) : null
  const since = isOffline && seen && Number.isFinite(seen.getTime()) ? seen : null
  const duration = since ? formatDuration(now.getTime() - since.getTime()) : null
  return {
    isOffline,
    isDisabled,
    since,
    duration,
    label: isOffline ? (duration ? `Offline ${duration}` : 'Offline') : null,
    reason: isOffline ? String(device.error_message || '').trim() || null : null,
  }
}

/** Path to device detail page. */
export function deviceDetailPath(make, deviceId) {
  return `/devices/${make}/${encodeURIComponent(deviceId)}`
}

/** API base of one device. */
export function deviceApiPath(make, deviceId) {
  return `/api/devices/${make}/${encodeURIComponent(deviceId)}`
}

/** Legacy path redirects still work; prefer unified path. */
export function legacyDevicePath(make, deviceId) {
  if (make === 'avalon') return `/avalon/device/${deviceId}`
  return `/bitaxe/device/${deviceId}`
}

export const DEVICE_FORM_FIELDS = ['make', 'device_id', 'device_name', 'ip_address']

/** Lowercase, hyphen-separated ID derived from a device name. */
export function slugifyDeviceId(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const HOSTNAME_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i

export function isValidHost(value) {
  const v = String(value || '').trim()
  if (!v) return false
  if (/^[\d.]+$/.test(v)) return IPV4_RE.test(v)
  return HOSTNAME_RE.test(v)
}

/** Client-side check of the Add/Edit Device form; returns { field: message }. */
export function validateDeviceForm(form) {
  const errors = {}
  if (!String(form.device_name || '').trim()) {
    errors.device_name = 'Enter a miner name.'
  }
  if (!String(form.device_id || '').trim()) {
    errors.device_id = 'Enter a miner ID (it is filled in from the name).'
  }
  if (!String(form.ip_address || '').trim()) {
    errors.ip_address = 'Enter the IP address or hostname.'
  } else if (!isValidHost(form.ip_address)) {
    errors.ip_address = 'Enter a valid IPv4 address (for example 192.168.1.100) or hostname.'
  }
  return errors
}

/** Maps a DRF validation body ({ field: [msgs] }) to { field: message } for known form fields. */
export function mapDeviceApiErrors(data) {
  const errors = {}
  if (!data || typeof data !== 'object') return errors
  for (const field of DEVICE_FORM_FIELDS) {
    const raw = data[field]
    if (raw === undefined) continue
    const msg = Array.isArray(raw) ? raw.join(' ') : String(raw)
    errors[field] = msg === 'This field may not be blank.' || msg === 'This field is required.'
      ? 'This field is required.'
      : msg
  }
  return errors
}

/** Returns the errors object without the given fields. */
export function clearFieldErrors(errors, fields) {
  if (!fields.some((f) => f in errors)) return errors
  const next = { ...errors }
  for (const f of fields) delete next[f]
  return next
}

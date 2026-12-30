export const DEFAULT_TEMP_LIMIT_C = 80
const WARNING_MARGIN_C = 10

/** 'critical' from the user's alert limit, 'warning' from 10 °C below it, null when normal or unknown. */
export function temperatureTone(celsius, limit) {
  if (celsius == null || !Number.isFinite(Number(celsius))) return null
  const max = Number(limit) || DEFAULT_TEMP_LIMIT_C
  if (celsius >= max) return 'critical'
  if (celsius >= max - WARNING_MARGIN_C) return 'warning'
  return null
}

export function temperatureClass(celsius, limit) {
  return {
    critical: 'text-status-critical-fg',
    warning: 'text-status-warning-fg',
  }[temperatureTone(celsius, limit)] || ''
}

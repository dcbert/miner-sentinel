export const SETTINGS_TABS = [
  { value: 'devices', label: 'Miners' },
  { value: 'pool', label: 'Pool' },
  { value: 'alerts', label: 'Alerts' },
  { value: 'data', label: 'Data & costs' },
  { value: 'users', label: 'Users' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'about', label: 'About' },
]

// Old tab names that existing links still use
const TAB_ALIASES = { notifications: 'alerts', collector: 'data', miners: 'devices' }

// What a user without the admin role can open
const USER_TABS = [
  { value: 'users', label: 'Account' },
  ...SETTINGS_TABS.filter((t) => t.value === 'appearance' || t.value === 'about'),
]

export const settingsTabs = (isAdmin) => (isAdmin ? SETTINGS_TABS : USER_TABS)

export function resolveSettingsTab(param, tabs = SETTINGS_TABS) {
  const tab = TAB_ALIASES[param] || param
  return tabs.some((t) => t.value === tab) ? tab : tabs[0].value
}

export const pollsToMinutes = (polls, intervalMinutes) => polls * intervalMinutes

export function minutesToPolls(minutes, intervalMinutes, { min = 1, max = Infinity } = {}) {
  const polls = Math.round(minutes / intervalMinutes)
  return Math.min(max, Math.max(min, polls))
}

export function channelsReady(settings) {
  return {
    telegram: !!(
      settings.telegram_enabled &&
      (settings.telegram_bot_token_configured || settings.telegram_bot_token) &&
      settings.telegram_chat_id
    ),
    discord: !!(
      settings.discord_enabled &&
      (settings.discord_webhook_url_configured || settings.discord_webhook_url)
    ),
    ntfy: !!(settings.ntfy_enabled && (settings.ntfy_url || '').trim()),
    gotify: !!(
      settings.gotify_enabled &&
      (settings.gotify_url || '').trim() &&
      (settings.gotify_token_configured || settings.gotify_token)
    ),
    webhook: !!(
      settings.webhook_enabled &&
      (settings.webhook_url_configured || settings.webhook_url)
    ),
  }
}

export const CHANNEL_LABELS = {
  telegram: 'Telegram',
  discord: 'Discord',
  ntfy: 'ntfy',
  gotify: 'Gotify',
  webhook: 'Webhook',
}

export function activeChannelNames(settings) {
  return Object.entries(channelsReady(settings))
    .filter(([, on]) => on)
    .map(([key]) => CHANNEL_LABELS[key])
}

const TAB_FIELDS = {
  pool: [
    'pool_type',
    'ckpool_address',
    'ckpool_url',
    'publicpool_address',
    'publicpool_url',
    'btcpowlab_address',
    'btcpowlab_url',
    'parasite_address',
    'parasite_url',
  ],
  data: [
    'polling_interval_minutes',
    'device_check_interval_minutes',
    'metrics_retention_days',
    'alert_retention_days',
    'energy_rate',
    'energy_currency',
    'energy_second_rate_enabled',
    'energy_second_rate',
    'energy_second_rate_start',
    'energy_second_rate_end',
    'show_revenue_stats',
    'firmware_check_enabled',
  ],
  alerts: [
    'telegram_enabled',
    'telegram_bot_token',
    'telegram_chat_id',
    'discord_enabled',
    'discord_webhook_url',
    'ntfy_enabled',
    'ntfy_url',
    'ntfy_token',
    'gotify_enabled',
    'gotify_url',
    'gotify_token',
    'webhook_enabled',
    'webhook_url',
    'notification_rules',
    'quiet_hours_enabled',
    'quiet_hours_start',
    'quiet_hours_end',
    'alert_repeat_minutes',
    'clear_secrets',
    // Remove turns these off, so Discard has to bring them back
    'telegram_bot_token_configured',
    'discord_webhook_url_configured',
    'ntfy_token_configured',
    'gotify_token_configured',
    'webhook_url_configured',
  ],
}

export const SAVEABLE_TABS = Object.keys(TAB_FIELDS)

export function tabFieldsOf(tab, settings) {
  return Object.fromEntries((TAB_FIELDS[tab] || []).map((k) => [k, settings[k]]))
}

export function isTabDirty(tab, current, saved) {
  if (!TAB_FIELDS[tab] || !saved) return false
  return JSON.stringify(tabFieldsOf(tab, current)) !== JSON.stringify(tabFieldsOf(tab, saved))
}

/** Text for a rejected save of the collector settings; `labels` names the form fields. */
export function saveErrorText(err, labels, fallback) {
  const { error, errors } = err.response?.data || {}
  if (!errors) return error || fallback
  return Object.entries(errors)
    .map(([field, messages]) => `${labels[field] || field}: ${[].concat(messages).join(' ')}`)
    .join(' ')
}

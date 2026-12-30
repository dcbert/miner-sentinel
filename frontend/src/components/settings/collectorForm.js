/** Form values of the saved settings. Secrets are never sent by the API, so they start empty. */
export function toSettingsForm(data) {
  return {
    polling_interval_minutes: data.polling_interval_minutes || 2,
    device_check_interval_minutes: data.device_check_interval_minutes || 5,
    pool_type: data.pool_type || 'ckpool',
    ckpool_address: data.ckpool_address || '',
    ckpool_url: data.ckpool_url || 'https://eusolo.ckpool.org',
    publicpool_address: data.publicpool_address || '',
    publicpool_url: data.publicpool_url || 'http://localhost:3334',
    btcpowlab_address: data.btcpowlab_address || '',
    btcpowlab_url: data.btcpowlab_url || 'https://btcpowlab-pool.com/public/v1',
    parasite_address: data.parasite_address || '',
    parasite_url: data.parasite_url || 'https://parasite.space/api',
    telegram_enabled: data.telegram_enabled || false,
    telegram_bot_token: '',
    telegram_chat_id: data.telegram_chat_id || '',
    telegram_bot_token_configured: data.telegram_bot_token_configured || false,
    discord_enabled: data.discord_enabled || false,
    discord_webhook_url: '',
    discord_webhook_url_configured: data.discord_webhook_url_configured || false,
    ntfy_enabled: data.ntfy_enabled || false,
    ntfy_url: data.ntfy_url || '',
    ntfy_token: '',
    ntfy_token_configured: data.ntfy_token_configured || false,
    gotify_enabled: data.gotify_enabled || false,
    gotify_url: data.gotify_url || '',
    gotify_token: '',
    gotify_token_configured: data.gotify_token_configured || false,
    webhook_enabled: data.webhook_enabled || false,
    webhook_url: '',
    webhook_url_configured: data.webhook_url_configured || false,
    notification_rules: data.notification_rules || {},
    quiet_hours_enabled: data.quiet_hours_enabled || false,
    quiet_hours_start: data.quiet_hours_start || '22:00',
    quiet_hours_end: data.quiet_hours_end || '07:00',
    alert_repeat_minutes: data.alert_repeat_minutes ?? 60,
    metrics_retention_days: data.metrics_retention_days ?? 90,
    alert_retention_days: data.alert_retention_days ?? 0,
    energy_rate: data.energy_rate ?? 0.12,
    energy_currency: data.energy_currency || 'USD',
    energy_second_rate_enabled: data.energy_second_rate_enabled || false,
    energy_second_rate: data.energy_second_rate ?? 0.12,
    energy_second_rate_start: data.energy_second_rate_start || '23:00',
    energy_second_rate_end: data.energy_second_rate_end || '07:00',
    show_revenue_stats: data.show_revenue_stats ?? true,
    firmware_check_enabled: data.firmware_check_enabled ?? true,
  }
}

const SECRETS = ['telegram_bot_token', 'discord_webhook_url', 'ntfy_token', 'gotify_token', 'webhook_url']

/** An empty secret is left out, so that the server keeps its value. */
export function toSettingsPayload(form) {
  const payload = { ...form }
  for (const name of SECRETS) {
    if (!payload[name]) delete payload[name]
  }
  return payload
}

import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { tabFieldsOf } from '@/lib/settings'
import NotificationsSettings from '../NotificationsSettings'

vi.mock('@/lib/api', () => ({ default: { post: vi.fn() } }))

const rule = (label, extra = {}) => ({ enabled: true, label, description: '', severity: 'warn', ...extra })

const full = () => ({
  polling_interval_minutes: 2,
  pool_type: 'ckpool',
  energy_rate: 0.12,
  telegram_enabled: false,
  telegram_bot_token: '',
  telegram_chat_id: '111',
  telegram_bot_token_configured: true,
  discord_enabled: false,
  discord_webhook_url: '',
  discord_webhook_url_configured: true,
  ntfy_enabled: false,
  ntfy_url: 'https://ntfy.sh/old',
  ntfy_token: '',
  ntfy_token_configured: true,
  gotify_enabled: false,
  gotify_url: 'https://gotify.old',
  gotify_token: '',
  gotify_token_configured: true,
  webhook_enabled: false,
  webhook_url: '',
  webhook_url_configured: true,
  quiet_hours_enabled: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  alert_repeat_minutes: 60,
  notification_rules: {
    device_offline: rule('Miner offline'),
    device_online: rule('Miner back online'),
    hashrate_stagnation: rule('Hashrate stagnation', { threshold_collections: 3, tolerance_ghs: 0.1 }),
    auto_restart: rule('Auto-restart on stagnation'),
    best_difficulty: rule('New best difficulty', { min_improvement_percent: 5 }),
    temperature_high: rule('High temperature', { threshold_c: 80, duration_polls: 2 }),
    fan_dead: rule('Fan not spinning'),
    pool_down: rule('Pool stats unavailable', { stale_minutes: 30 }),
    collector_down: rule('Collector unhealthy'),
    expected_hashrate_drop: rule('Hashrate below expected', { drop_percent: 30 }),
    block_found: rule('Block found'),
    near_miss: rule('Near miss', { enabled: false, percent: 10 }),
    weekly_summary: rule('Weekly summary', { enabled: false, last_sent_at: '2026-01-01T00:00:00Z' }),
  },
})

let latest

function Harness() {
  const [settings, setSettings] = useState(full)
  latest = settings
  return <NotificationsSettings settings={settings} setSettings={setSettings} />
}

const click = (name, role = 'switch') => fireEvent.click(screen.getByRole(role, { name }))
const type = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
const openChannel = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))

describe('alerts settings payload', () => {
  it('is not changed by opening every channel', () => {
    render(<Harness />)
    for (const name of ['Telegram', 'Discord', 'ntfy', 'Gotify', 'Webhook']) openChannel(name)
    expect(latest).toEqual(full())
  })

  it('carries every value that can be edited', () => {
    render(<Harness />)

    openChannel('Telegram')
    click('Send alerts to Telegram')
    click('Change Telegram bot token', 'button')
    type('Bot token', 'tg-token')
    type('Chat ID', '222')
    openChannel('Discord')
    click('Send alerts to Discord')
    click('Remove Discord webhook', 'button')
    openChannel('ntfy')
    click('Send alerts to ntfy')
    type('Topic URL', 'https://ntfy.sh/new')
    click('Change ntfy token', 'button')
    type('Access token (optional)', 'ntfy-token')
    openChannel('Gotify')
    click('Send alerts to Gotify')
    type('Server URL', 'https://gotify.new')
    click('Change Gotify token', 'button')
    type('App token', 'gotify-token')
    openChannel('Webhook')
    click('Send alerts to the webhook')
    click('Change webhook URL', 'button')
    type('Webhook URL', 'https://hooks.example.com/x')

    for (const [key, value] of Object.entries(full().notification_rules)) {
      if (key !== 'weekly_summary') click(value.label)
    }
    click('Weekly summary')
    type('High temperature: limit in °C', '75')
    type('High temperature: duration in minutes', '10')
    type('Hashrate below expected: percent', '20')
    type('Hashrate stagnation: minutes without change', '12')
    type('Hashrate stagnation: tolerance in GH/s', '0.5')
    type('New best difficulty: minimum improvement in percent', '7.5')
    type('Near miss: percent of network difficulty', '25')
    type('Pool stats unavailable: minutes without data', '45')

    click('Quiet hours')
    type('Quiet hours start (HH:MM)', '23:30')
    type('Quiet hours end (HH:MM)', '06:15')
    type('Repeat an open problem after, in minutes', '90')

    const rules = Object.fromEntries(
      Object.entries(full().notification_rules).map(([key, value]) => [key, { ...value, enabled: !value.enabled }]),
    )
    Object.assign(rules.temperature_high, { threshold_c: 75, duration_polls: 5 })
    Object.assign(rules.expected_hashrate_drop, { drop_percent: 20 })
    Object.assign(rules.hashrate_stagnation, { threshold_collections: 6, tolerance_ghs: 0.5 })
    Object.assign(rules.best_difficulty, { min_improvement_percent: 7.5 })
    Object.assign(rules.near_miss, { percent: 25 })
    Object.assign(rules.pool_down, { stale_minutes: 45 })

    const expected = {
      ...full(),
      telegram_enabled: true,
      telegram_bot_token: 'tg-token',
      telegram_chat_id: '222',
      discord_enabled: true,
      discord_webhook_url_configured: false,
      clear_secrets: ['discord_webhook_url'],
      ntfy_enabled: true,
      ntfy_url: 'https://ntfy.sh/new',
      ntfy_token: 'ntfy-token',
      gotify_enabled: true,
      gotify_url: 'https://gotify.new',
      gotify_token: 'gotify-token',
      webhook_enabled: true,
      webhook_url: 'https://hooks.example.com/x',
      quiet_hours_enabled: true,
      quiet_hours_start: '23:30',
      quiet_hours_end: '06:15',
      alert_repeat_minutes: 90,
      notification_rules: rules,
    }
    expect(latest).toEqual(expected)
    expect(tabFieldsOf('alerts', latest)).toEqual(tabFieldsOf('alerts', expected))
  })

  it('resets the rules to the same defaults as before', () => {
    render(<Harness />)
    click('Reset alerts to defaults', 'button')

    expect(latest.notification_rules).toEqual({
      device_offline: { enabled: true },
      device_online: { enabled: true },
      temperature_high: { enabled: true },
      fan_dead: { enabled: true },
      expected_hashrate_drop: { enabled: true },
      hashrate_stagnation: { enabled: true, threshold_collections: 3, tolerance_ghs: 0.1 },
      auto_restart: { enabled: true },
      pool_down: { enabled: true },
      collector_down: { enabled: true },
      best_difficulty: { enabled: true, min_improvement_percent: 5 },
      block_found: { enabled: true },
      near_miss: { enabled: false, percent: 10 },
    })
    expect(screen.getByRole('switch', { name: 'High temperature' })).toBeInTheDocument()
  })
})

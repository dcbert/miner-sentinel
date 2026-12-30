import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '@/lib/api'
import NotificationsSettings from '../NotificationsSettings'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

let latest

function Harness({ initial }) {
  const [settings, setSettings] = useState({ notification_rules: {}, ...initial })
  latest = settings
  return <NotificationsSettings settings={settings} setSettings={setSettings} />
}

const row = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('alert channels', () => {
  beforeEach(() => {
    api.post.mockReset()
  })

  it('says the state of each channel in words', () => {
    render(
      <Harness
        initial={{
          ntfy_enabled: true,
          ntfy_url: 'https://ntfy.sh/a',
          discord_webhook_url_configured: true,
        }}
      />,
    )

    expect(row('ntfy')).toHaveTextContent('On')
    expect(row('Discord')).toHaveTextContent('Off')
    expect(row('Telegram')).toHaveTextContent('Not set up')
    expect(screen.queryByText(/No channel is on/)).not.toBeInTheDocument()
  })

  it('opens one channel at a time', async () => {
    render(<Harness />)

    await userEvent.click(row('Telegram'))
    expect(row('Telegram')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Bot token')).toHaveAccessibleDescription(/BotFather/)

    await userEvent.click(row('ntfy'))
    expect(row('Telegram')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Bot token')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Topic URL')).toBeInTheDocument()
  })

  it('keeps a failed test on the row after it is closed', async () => {
    api.post.mockRejectedValue({ response: { data: { error: 'wrong token' } } })
    render(<Harness initial={{ ntfy_enabled: true, ntfy_url: 'https://ntfy.sh/a' }} />)

    await userEvent.click(row('ntfy'))
    await userEvent.click(screen.getByRole('button', { name: 'Send test message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ntfy: wrong token')
    expect(api.post).toHaveBeenCalledWith(
      '/api/settings/collector/test-push/',
      expect.objectContaining({ channel: 'ntfy', ntfy_url: 'https://ntfy.sh/a', force: true }),
    )

    await userEvent.click(row('ntfy'))
    expect(row('ntfy')).toHaveTextContent('Last test failed')
  })

  it('marks a saved Discord webhook for removal', async () => {
    render(<Harness initial={{ discord_enabled: true, discord_webhook_url_configured: true }} />)

    await userEvent.click(row('Discord'))
    await userEvent.click(screen.getByRole('button', { name: 'Remove Discord webhook' }))

    expect(latest.clear_secrets).toEqual(['discord_webhook_url'])
    expect(latest.discord_webhook_url_configured).toBe(false)
  })

  it('goes back to the saved secret when a change is dropped', async () => {
    render(<Harness initial={{ gotify_token_configured: true }} />)

    await userEvent.click(row('Gotify'))
    await userEvent.click(screen.getByRole('button', { name: 'Change Gotify token' }))
    await userEvent.type(screen.getByLabelText('App token'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Keep saved Gotify token' }))

    expect(latest.gotify_token).toBe('')
    expect(screen.getByRole('button', { name: 'Change Gotify token' })).toBeInTheDocument()
  })
})

describe('alert events', () => {
  it('keeps the text and limits of an event that is off', () => {
    render(<Harness initial={{ notification_rules: { temperature_high: { enabled: false } } }} />)

    expect(screen.getByRole('switch', { name: 'High temperature' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByLabelText('High temperature: limit in °C')).toHaveValue(80)
  })

  it('has the weekly summary off by default and stores it in the notification rules', async () => {
    render(<Harness />)
    const toggle = screen.getByRole('switch', { name: 'Weekly summary' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    await userEvent.click(toggle)
    expect(latest.notification_rules.weekly_summary).toEqual({ enabled: true })
  })
})

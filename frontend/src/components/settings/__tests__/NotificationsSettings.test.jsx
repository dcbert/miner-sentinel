import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import NotificationsSettings from '../NotificationsSettings'

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

function Harness({ initial, onChange }) {
  const [settings, setSettings] = useState(initial)
  return (
    <NotificationsSettings
      settings={settings}
      setSettings={(s) => {
        setSettings(s)
        onChange(s)
      }}
      onSave={() => {}}
      saving={false}
    />
  )
}

describe('NotificationsSettings secrets', () => {
  it('marks a saved Discord webhook for removal', async () => {
    const onChange = vi.fn()
    render(
      <Harness
        initial={{
          discord_enabled: true,
          discord_webhook_url: '',
          discord_webhook_url_configured: true,
          notification_rules: {},
        }}
        onChange={onChange}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Remove Discord webhook' }))

    const latest = onChange.mock.calls.at(-1)[0]
    expect(latest.clear_secrets).toEqual(['discord_webhook_url'])
    expect(latest.discord_webhook_url_configured).toBe(false)
  })
})

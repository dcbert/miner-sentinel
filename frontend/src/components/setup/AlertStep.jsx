import StepError from '@/components/setup/StepError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import api from '@/lib/api'
import { CHANNEL_LABELS, saveErrorText } from '@/lib/settings'
import { useState } from 'react'

const CHANNEL_FIELDS = {
  telegram: [
    { name: 'telegram_bot_token', label: 'Bot token', secret: true },
    { name: 'telegram_chat_id', label: 'Chat ID' },
  ],
  discord: [{ name: 'discord_webhook_url', label: 'Webhook URL', secret: true }],
  ntfy: [
    { name: 'ntfy_url', label: 'Topic URL', placeholder: 'https://ntfy.sh/your-topic' },
    { name: 'ntfy_token', label: 'Access token (optional)', secret: true, optional: true },
  ],
  gotify: [
    { name: 'gotify_url', label: 'Server URL' },
    { name: 'gotify_token', label: 'App token', secret: true },
  ],
  webhook: [{ name: 'webhook_url', label: 'Webhook URL', secret: true }],
}

export default function AlertStep({ onNext }) {
  const [channel, setChannel] = useState('telegram')
  const [values, setValues] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const fields = CHANNEL_FIELDS[channel]
  const complete = fields.every((f) => f.optional || values[f.name]?.trim())

  const save = async (e) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const payload = { [`${channel}_enabled`]: true }
    for (const { name } of fields) {
      if (values[name]?.trim()) payload[name] = values[name].trim()
    }
    try {
      await api.post('/api/settings/collector/', payload)
      onNext()
    } catch (err) {
      const labels = Object.fromEntries(fields.map((f) => [f.name, f.label]))
      setError(saveErrorText(err, labels, 'Could not save the alert channel.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <StepError message={error} />
      <div className="space-y-2">
        <Label htmlFor="setup_channel">Channel</Label>
        <Select id="setup_channel" value={channel} onValueChange={setChannel}>
          {Object.keys(CHANNEL_FIELDS).map((key) => (
            <SelectOption key={key} value={key}>{CHANNEL_LABELS[key]}</SelectOption>
          ))}
        </Select>
      </div>
      {fields.map((f) => (
        <div key={f.name} className="space-y-2">
          <Label htmlFor={`setup_${f.name}`}>{f.label}</Label>
          <Input
            id={`setup_${f.name}`}
            type={f.secret ? 'password' : 'text'}
            autoComplete="off"
            placeholder={f.placeholder}
            value={values[f.name] || ''}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        You can send a test message and add more channels later in Settings → Alerts.
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onNext}>Skip</Button>
        <Button type="submit" disabled={saving || !complete}>Save and continue</Button>
      </div>
    </form>
  )
}

import { RowSwitch } from '@/components/settings/alerts/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, Send } from 'lucide-react'
import { useState } from 'react'

function SecretField({ spec, settings, setSettings }) {
  const { field, label, secret, placeholder } = spec
  const [replacing, setReplacing] = useState(false)
  const id = `alerts-${field}`
  const saved = settings[`${field}_configured`]
  const helpId = spec.help ? `${id}-help` : undefined

  const remove = () =>
    setSettings({
      ...settings,
      [field]: '',
      [`${field}_configured`]: false,
      clear_secrets: [...new Set([...(settings.clear_secrets || []), field])],
    })

  if (saved && !replacing && !settings[field]) {
    return (
      <div role="group" aria-labelledby={`${id}-label`} aria-describedby={helpId} className="space-y-1.5">
        <p id={`${id}-label`} className="text-sm font-medium">{label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm text-muted-foreground">Saved, not shown</span>
          <Button type="button" variant="outline" size="sm" className="h-11 sm:h-9" aria-label={`Change ${secret}`} onClick={() => setReplacing(true)}>
            Change
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-9" aria-label={`Remove ${secret}`} onClick={remove}>
            Remove
          </Button>
        </div>
        <Help id={helpId}>{spec.help}</Help>
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="off"
          className="h-11 sm:h-10"
          placeholder={placeholder}
          aria-describedby={helpId}
          value={settings[field] || ''}
          onChange={(e) => setSettings({ ...settings, [field]: e.target.value })}
        />
        {saved && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 shrink-0 sm:h-10"
            aria-label={`Keep saved ${secret}`}
            onClick={() => {
              setReplacing(false)
              setSettings({ ...settings, [field]: '' })
            }}
          >
            Keep saved
          </Button>
        )}
      </div>
      <Help id={helpId}>{spec.help}</Help>
    </div>
  )
}

function Help({ id, children }) {
  return children ? <p id={id} className="text-sm text-muted-foreground">{children}</p> : null
}

export default function ChannelForm({ channel, settings, setSettings, result, onTest }) {
  const { key, name, fields } = channel
  const enabledId = `alerts-${key}-enabled`
  const resultId = `alerts-${key}-result`

  return (
    <div className="max-w-xl space-y-4 pb-5 pt-1">
      <div className="flex min-h-8 items-center gap-3">
        <RowSwitch
          id={enabledId}
          checked={!!settings[`${key}_enabled`]}
          onCheckedChange={(checked) => setSettings({ ...settings, [`${key}_enabled`]: checked })}
        />
        <label htmlFor={enabledId} className="text-sm font-medium">
          Send alerts to {name === 'Webhook' ? 'the webhook' : name}
        </label>
      </div>

      {fields.map((spec) =>
        spec.secret ? (
          <SecretField key={spec.field} spec={spec} settings={settings} setSettings={setSettings} />
        ) : (
          <div key={spec.field} className="space-y-1.5">
            <Label htmlFor={`alerts-${spec.field}`}>{spec.label}</Label>
            <Input
              id={`alerts-${spec.field}`}
              className="h-11 sm:h-10"
              placeholder={spec.placeholder}
              aria-describedby={spec.help ? `alerts-${spec.field}-help` : undefined}
              value={settings[spec.field] || ''}
              onChange={(e) => setSettings({ ...settings, [spec.field]: e.target.value })}
            />
            <Help id={`alerts-${spec.field}-help`}>{spec.help}</Help>
          </div>
        ),
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 sm:h-9"
          disabled={result?.pending}
          aria-describedby={result && !result.pending ? resultId : undefined}
          onClick={onTest}
        >
          {result?.pending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Send className="mr-2 h-4 w-4" aria-hidden />
          )}
          Send test message
        </Button>
        {result && !result.pending && (
          <p
            id={resultId}
            role={result.ok ? 'status' : 'alert'}
            className={`text-sm ${result.ok ? 'text-status-online-fg' : 'text-status-critical-fg'}`}
          >
            {name}: {result.message}
          </p>
        )}
      </div>
    </div>
  )
}

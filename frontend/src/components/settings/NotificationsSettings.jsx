/**
 * Alerts settings UI: delivery channels + per-event rules.
 */
import { Alert, AlertDescription } from '@/components/ui/alert'
import StatusBadge from '@/components/status/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import api from '@/lib/api'
import { CHANNEL_LABELS, channelsReady as getChannelsReady, minutesToPolls, pollsToMinutes } from '@/lib/settings'
import {
  AlertTriangle,
  Award,
  Bell,
  CheckCircle2,
  Edit,
  EyeOff,
  Fan,
  Loader2,
  MessageCircle,
  Moon,
  Power,
  RefreshCw,
  Send,
  Server,
  Thermometer,
  Trash2,
  TrendingDown,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useMemo, useState } from 'react'

// Rules store polls; the UI shows minutes using the poll interval
function MinutesInput({ id, polls, intervalMinutes, minPolls, maxPolls, onPollsChange }) {
  const [draft, setDraft] = useState(null)
  const minutes = pollsToMinutes(polls, intervalMinutes)
  return (
    <Input
      id={id}
      type="number"
      min={minPolls * intervalMinutes}
      max={maxPolls * intervalMinutes}
      step={intervalMinutes}
      value={draft ?? minutes}
      onChange={(e) => {
        setDraft(e.target.value)
        const value = parseFloat(e.target.value)
        if (Number.isFinite(value) && value > 0) {
          onPollsChange(minutesToPolls(value, intervalMinutes, { min: minPolls, max: maxPolls }))
        }
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

const ALERT_META = {
  device_offline: {
    icon: WifiOff,
    accent: 'text-status-critical-fg',
    bg: 'bg-status-critical/10',
  },
  device_online: {
    icon: Wifi,
    accent: 'text-status-online-fg',
    bg: 'bg-status-online/10',
  },
  hashrate_stagnation: {
    icon: AlertTriangle,
    accent: 'text-status-warning-fg',
    bg: 'bg-status-warning/10',
  },
  auto_restart: {
    icon: Power,
    accent: 'text-status-warning-fg',
    bg: 'bg-status-warning/10',
  },
  best_difficulty: {
    icon: Award,
    accent: 'text-status-online-fg',
    bg: 'bg-status-online/10',
  },
  temperature_high: {
    icon: Thermometer,
    accent: 'text-status-critical-fg',
    bg: 'bg-status-critical/10',
  },
  fan_dead: {
    icon: Fan,
    accent: 'text-status-critical-fg',
    bg: 'bg-status-critical/10',
  },
  pool_down: {
    icon: Server,
    accent: 'text-status-warning-fg',
    bg: 'bg-status-warning/10',
  },
  collector_down: {
    icon: Server,
    accent: 'text-status-critical-fg',
    bg: 'bg-status-critical/10',
  },
  expected_hashrate_drop: {
    icon: TrendingDown,
    accent: 'text-status-warning-fg',
    bg: 'bg-status-warning/10',
  },
}

const ALERT_ORDER = [
  'device_offline',
  'device_online',
  'temperature_high',
  'fan_dead',
  'expected_hashrate_drop',
  'hashrate_stagnation',
  'auto_restart',
  'pool_down',
  'collector_down',
  'best_difficulty',
]

export default function NotificationsSettings({ settings, setSettings }) {
  const [showTelegramToken, setShowTelegramToken] = useState(false)
  const [showDiscordWebhook, setShowDiscordWebhook] = useState(false)
  const [testing, setTesting] = useState(null) // 'telegram' | 'discord' | 'ntfy' | 'gotify' | 'webhook'
  const [testResult, setTestResult] = useState(null)
  const [showNtfyToken, setShowNtfyToken] = useState(false)
  const [showGotifyToken, setShowGotifyToken] = useState(false)
  const [showWebhookUrl, setShowWebhookUrl] = useState(false)

  const rules = settings.notification_rules || {}

  const enabledCount = useMemo(
    () => ALERT_ORDER.filter((k) => rules[k]?.enabled).length,
    [rules],
  )

  const channelsReady = useMemo(() => getChannelsReady(settings), [settings])
  const noChannel = !Object.values(channelsReady).some(Boolean)
  const intervalMinutes = settings.polling_interval_minutes || 2

  const updateRule = (key, patch) => {
    setSettings({
      ...settings,
      notification_rules: {
        ...rules,
        [key]: {
          ...(rules[key] || {}),
          ...patch,
        },
      },
    })
  }

  const removeSecret = (field) => {
    setSettings({
      ...settings,
      [field]: '',
      [`${field}_configured`]: false,
      clear_secrets: [...new Set([...(settings.clear_secrets || []), field])],
    })
  }

  const runTest = async (channel) => {
    setTesting(channel)
    setTestResult(null)
    try {
      let path
      let body = { force: true }
      if (channel === 'telegram') {
        path = '/api/settings/collector/test-telegram/'
        body = {
          force: true,
          telegram_bot_token: settings.telegram_bot_token || undefined,
          telegram_chat_id: settings.telegram_chat_id || undefined,
        }
      } else if (channel === 'discord') {
        path = '/api/settings/collector/test-discord/'
        body = {
          force: true,
          discord_webhook_url: settings.discord_webhook_url || undefined,
        }
      } else {
        path = '/api/settings/collector/test-push/'
        body = {
          force: true,
          channel,
          ntfy_url: settings.ntfy_url || undefined,
          ntfy_token: settings.ntfy_token || undefined,
          gotify_url: settings.gotify_url || undefined,
          gotify_token: settings.gotify_token || undefined,
          webhook_url: settings.webhook_url || undefined,
        }
      }
      const res = await api.post(path, body)
      setTestResult({
        ok: true,
        channel,
        message: res.data?.message || 'Test sent successfully',
      })
    } catch (err) {
      setTestResult({
        ok: false,
        channel,
        message:
          err.response?.data?.error ||
          err.response?.data?.detail ||
          'Test failed',
      })
    } finally {
      setTesting(null)
    }
  }

  const channelLabel = (ch) => CHANNEL_LABELS[ch] || ch

  return (
    <div className="space-y-6">
      {noChannel && (
        <Alert className="border-status-warning/50 bg-status-warning/10">
          <AlertTriangle className="h-4 w-4 text-status-warning-fg" />
          <AlertDescription className="text-status-warning-fg">
            No channel is on. Alerts are only saved in Activity.
          </AlertDescription>
        </Alert>
      )}

      {/* Overview strip */}
      <Card className="border-border/80">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-primary/10">
                <Bell className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Alerts</h2>
                <p className="text-sm text-muted-foreground mt-0.5 max-w-xl">
                  Choose delivery channels and which fleet events should alert you.
                  Secrets stay on the server; leave token fields blank to keep existing values.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {noChannel ? (
                <StatusBadge status="warning">
                  {enabledCount}/{ALERT_ORDER.length} alerts on, none delivered
                </StatusBadge>
              ) : (
                <Badge variant="outline" className="font-normal">
                  {enabledCount}/{ALERT_ORDER.length} alerts on
                </Badge>
              )}
              <StatusBadge status={channelsReady.telegram ? 'ok' : 'disabled'}>
                Telegram {channelsReady.telegram ? 'ready' : 'off'}
              </StatusBadge>
              <StatusBadge status={channelsReady.discord ? 'ok' : 'disabled'}>
                Discord {channelsReady.discord ? 'ready' : 'off'}
              </StatusBadge>
              <StatusBadge status={channelsReady.ntfy ? 'ok' : 'disabled'}>
                ntfy {channelsReady.ntfy ? 'ready' : 'off'}
              </StatusBadge>
              <StatusBadge status={channelsReady.gotify ? 'ok' : 'disabled'}>
                Gotify {channelsReady.gotify ? 'ready' : 'off'}
              </StatusBadge>
              <StatusBadge status={channelsReady.webhook ? 'ok' : 'disabled'}>
                Webhook {channelsReady.webhook ? 'ready' : 'off'}
              </StatusBadge>
            </div>
          </div>
        </CardContent>
      </Card>

      {testResult && (
        <Alert variant={testResult.ok ? 'default' : 'destructive'}>
          {testResult.ok ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertTriangle className="h-4 w-4" />
          )}
          <AlertDescription>
            {channelLabel(testResult.channel)}: {testResult.message}
          </AlertDescription>
        </Alert>
      )}

      {/* Channels */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Telegram */}
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-muted">
                  <Send className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <CardTitle className="text-base">Telegram</CardTitle>
                  <CardDescription className="text-xs">Bot API messages</CardDescription>
                </div>
              </div>
              <Switch
                checked={!!settings.telegram_enabled}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, telegram_enabled: checked })
                }
                aria-label="Enable Telegram"
              />
            </div>
          </CardHeader>
          <CardContent className={`space-y-4 ${settings.telegram_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="space-y-2">
              <Label htmlFor="tg-token">Bot token</Label>
              {settings.telegram_bot_token_configured && !showTelegramToken ? (
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-2 rounded-md border bg-muted/40 text-sm">
                    <StatusBadge status="ok">Configured</StatusBadge>
                    <span className="ml-2 text-muted-foreground text-xs">Leave blank to keep</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setShowTelegramToken(true)}
                    title="Change token"
                    aria-label="Change Telegram bot token"
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeSecret('telegram_bot_token')}
                    title="Remove Telegram bot token"
                    aria-label="Remove Telegram bot token"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    id="tg-token"
                    type="password"
                    autoComplete="off"
                    placeholder="123456:ABC-DEF..."
                    value={settings.telegram_bot_token || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, telegram_bot_token: e.target.value })
                    }
                  />
                  {settings.telegram_bot_token_configured && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => {
                        setShowTelegramToken(false)
                        setSettings({ ...settings, telegram_bot_token: '' })
                      }}
                      aria-label="Keep existing Telegram bot token"
                    >
                      <EyeOff className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                Create a bot with @BotFather, then paste the token here.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tg-chat">Chat ID</Label>
              <Input
                id="tg-chat"
                placeholder="e.g. 123456789"
                value={settings.telegram_chat_id || ''}
                onChange={(e) =>
                  setSettings({ ...settings, telegram_chat_id: e.target.value })
                }
              />
              <p className="text-[11px] text-muted-foreground">
                Personal or group chat ID (@userinfobot can help).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={testing === 'telegram'}
              onClick={() => runTest('telegram')}
            >
              {testing === 'telegram' ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4 mr-2" />
              )}
              Send test message
            </Button>
          </CardContent>
        </Card>

        {/* Discord */}
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-muted">
                  <MessageCircle className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <CardTitle className="text-base">Discord</CardTitle>
                  <CardDescription className="text-xs">Channel webhook embeds</CardDescription>
                </div>
              </div>
              <Switch
                checked={!!settings.discord_enabled}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, discord_enabled: checked })
                }
                aria-label="Enable Discord"
              />
            </div>
          </CardHeader>
          <CardContent className={`space-y-4 ${settings.discord_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="space-y-2">
              <Label htmlFor="dc-hook">Webhook URL</Label>
              {settings.discord_webhook_url_configured && !showDiscordWebhook ? (
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-2 rounded-md border bg-muted/40 text-sm">
                    <StatusBadge status="ok">Configured</StatusBadge>
                    <span className="ml-2 text-muted-foreground text-xs">Leave blank to keep</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setShowDiscordWebhook(true)}
                    aria-label="Change Discord webhook"
                    title="Change webhook"
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeSecret('discord_webhook_url')}
                    title="Remove Discord webhook"
                    aria-label="Remove Discord webhook"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    id="dc-hook"
                    type="password"
                    autoComplete="off"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={settings.discord_webhook_url || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, discord_webhook_url: e.target.value })
                    }
                  />
                  {settings.discord_webhook_url_configured && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => {
                        setShowDiscordWebhook(false)
                        setSettings({ ...settings, discord_webhook_url: '' })
                      }}
                      aria-label="Keep existing Discord webhook"
                    >
                      <EyeOff className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                Server Settings → Integrations → Webhooks → New Webhook.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              disabled={testing === 'discord'}
              onClick={() => runTest('discord')}
            >
              {testing === 'discord' ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Send className="h-4 w-4 mr-2" />
              )}
              Send test embed
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* ntfy / Gotify / webhook */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-muted">
                  <Bell className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <CardTitle className="text-base">ntfy</CardTitle>
                  <CardDescription className="text-xs">Topic URL push (Umbrel-friendly)</CardDescription>
                </div>
              </div>
              <Switch
                checked={!!settings.ntfy_enabled}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, ntfy_enabled: checked })
                }
                aria-label="Enable ntfy"
              />
            </div>
          </CardHeader>
          <CardContent className={`space-y-3 ${settings.ntfy_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="space-y-1.5">
              <Label htmlFor="ntfy-url">Topic URL</Label>
              <Input
                id="ntfy-url"
                placeholder="https://ntfy.sh/mytopic"
                value={settings.ntfy_url || ''}
                onChange={(e) => setSettings({ ...settings, ntfy_url: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ntfy-token">Access token (optional)</Label>
              {settings.ntfy_token_configured && !showNtfyToken ? (
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-2 rounded-md border bg-muted/40 text-sm">
                    <StatusBadge status="ok">Configured</StatusBadge>
                  </div>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowNtfyToken(true)} aria-label="Change ntfy token">
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeSecret('ntfy_token')}
                    title="Remove ntfy token"
                    aria-label="Remove ntfy token"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Input
                  id="ntfy-token"
                  type="password"
                  autoComplete="off"
                  value={settings.ntfy_token || ''}
                  onChange={(e) => setSettings({ ...settings, ntfy_token: e.target.value })}
                />
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing === 'ntfy'}
              onClick={() => runTest('ntfy')}
            >
              {testing === 'ntfy' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
              Send test
            </Button>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-muted">
                  <Server className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <CardTitle className="text-base">Gotify</CardTitle>
                  <CardDescription className="text-xs">Self-hosted push server</CardDescription>
                </div>
              </div>
              <Switch
                checked={!!settings.gotify_enabled}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, gotify_enabled: checked })
                }
                aria-label="Enable Gotify"
              />
            </div>
          </CardHeader>
          <CardContent className={`space-y-3 ${settings.gotify_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="space-y-1.5">
              <Label htmlFor="gotify-url">Server URL</Label>
              <Input
                id="gotify-url"
                placeholder="https://gotify.example.com"
                value={settings.gotify_url || ''}
                onChange={(e) => setSettings({ ...settings, gotify_url: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gotify-token">App token</Label>
              {settings.gotify_token_configured && !showGotifyToken ? (
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-2 rounded-md border bg-muted/40 text-sm">
                    <StatusBadge status="ok">Configured</StatusBadge>
                  </div>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowGotifyToken(true)} aria-label="Change Gotify token">
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeSecret('gotify_token')}
                    title="Remove Gotify token"
                    aria-label="Remove Gotify token"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Input
                  id="gotify-token"
                  type="password"
                  autoComplete="off"
                  value={settings.gotify_token || ''}
                  onChange={(e) => setSettings({ ...settings, gotify_token: e.target.value })}
                />
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing === 'gotify'}
              onClick={() => runTest('gotify')}
            >
              {testing === 'gotify' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
              Send test
            </Button>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-500/10">
                  <Send className="h-4 w-4 text-slate-500" />
                </div>
                <div>
                  <CardTitle className="text-base">Webhook</CardTitle>
                  <CardDescription className="text-xs">Generic JSON POST</CardDescription>
                </div>
              </div>
              <Switch
                checked={!!settings.webhook_enabled}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, webhook_enabled: checked })
                }
                aria-label="Enable webhook"
              />
            </div>
          </CardHeader>
          <CardContent className={`space-y-3 ${settings.webhook_enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="space-y-1.5">
              <Label htmlFor="webhook-url">Webhook URL</Label>
              {settings.webhook_url_configured && !showWebhookUrl ? (
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-2 rounded-md border bg-muted/40 text-sm">
                    <StatusBadge status="ok">Configured</StatusBadge>
                  </div>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowWebhookUrl(true)} aria-label="Change webhook URL">
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeSecret('webhook_url')}
                    title="Remove webhook URL"
                    aria-label="Remove webhook URL"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Input
                  id="webhook-url"
                  type="password"
                  autoComplete="off"
                  placeholder="https://hooks.example.com/..."
                  value={settings.webhook_url || ''}
                  onChange={(e) => setSettings({ ...settings, webhook_url: e.target.value })}
                />
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing === 'webhook'}
              onClick={() => runTest('webhook')}
            >
              {testing === 'webhook' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
              Send test
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Quiet hours + cadence */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-muted">
              <Moon className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <CardTitle className="text-base">Quiet hours & re-alert</CardTitle>
              <CardDescription className="text-xs">
                Suppress info/warn chat during quiet hours. Critical alerts always deliver.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="quiet-hours">Enable quiet hours</Label>
            <Switch
              id="quiet-hours"
              checked={!!settings.quiet_hours_enabled}
              onCheckedChange={(checked) =>
                setSettings({ ...settings, quiet_hours_enabled: checked })
              }
            />
          </div>
          <div
            className={`grid gap-3 sm:grid-cols-3 ${settings.quiet_hours_enabled ? '' : 'opacity-50'}`}
          >
            <div className="space-y-1.5">
              <Label htmlFor="quiet-start" className="text-xs">Start (HH:MM)</Label>
              <Input
id="quiet-start"
                value={settings.quiet_hours_start || '22:00'}
                disabled={!settings.quiet_hours_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, quiet_hours_start: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quiet-end" className="text-xs">End (HH:MM)</Label>
              <Input
id="quiet-end"
                value={settings.quiet_hours_end || '07:00'}
                disabled={!settings.quiet_hours_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, quiet_hours_end: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quiet-re-alert" className="text-xs">Re-alert (minutes)</Label>
              <Input
id="quiet-re-alert"
                type="number"
                min={5}
                max={1440}
                value={settings.alert_repeat_minutes ?? 60}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    alert_repeat_minutes: parseInt(e.target.value, 10) || 60,
                  })
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Alert rules */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Alert events</CardTitle>
          <CardDescription>
            Turn individual events off or tune thresholds without touching channel credentials.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {ALERT_ORDER.map((key) => {
            const rule = rules[key] || { enabled: true }
            const meta = ALERT_META[key] || ALERT_META.device_offline
            const Icon = meta.icon
            return (
              <div
                key={key}
                className="rounded-xl border border-border/80 bg-card/50 p-4 transition-colors hover:bg-muted/20"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex gap-3 min-w-0">
                    <div className={`p-2 rounded-lg shrink-0 ${meta.bg}`}>
                      <Icon className={`h-4 w-4 ${meta.accent}`} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium leading-none">
                          {rule.label || key}
                        </p>
                        {!rule.enabled && (
                          <Badge variant="secondary" className="text-[10px] font-normal">
                            Off
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {rule.description || ''}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={!!rule.enabled}
                    onCheckedChange={(checked) => updateRule(key, { enabled: checked })}
                    aria-label={`Toggle ${rule.label || key}`}
                    className="shrink-0 self-end sm:self-start"
                  />
                </div>

                {/* Tunable params */}
                {key === 'hashrate_stagnation' && rule.enabled && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 pl-0 sm:pl-11">
                    <div className="space-y-1.5">
                      <Label htmlFor={`rule-${key}-flat-minutes-before-alert`} className="text-xs">Flat for (minutes)</Label>
                      <MinutesInput
                        id={`rule-${key}-flat-minutes-before-alert`}
                        polls={rule.threshold_collections ?? 3}
                        intervalMinutes={intervalMinutes}
                        minPolls={2}
                        maxPolls={20}
                        onPollsChange={(polls) => updateRule(key, { threshold_collections: polls })}
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Alert when the hashrate stays unchanged for this long
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`rule-${key}-tolerance-gh-s`} className="text-xs">Tolerance (GH/s)</Label>
                      <Input
id={`rule-${key}-tolerance-gh-s`}
                        type="number"
                        min={0}
                        step={0.01}
                        value={rule.tolerance_ghs ?? 0.1}
                        onChange={(e) =>
                          updateRule(key, {
                            tolerance_ghs: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Samples within this GH/s range count as “unchanged”
                      </p>
                    </div>
                  </div>
                )}

                {key === 'best_difficulty' && rule.enabled && (
                  <div className="mt-4 max-w-xs pl-0 sm:pl-11 space-y-1.5">
                    <Label htmlFor={`rule-${key}-min-improvement`} className="text-xs">Min improvement %</Label>
                    <Input
id={`rule-${key}-min-improvement`}
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={rule.min_improvement_percent ?? 5}
                      onChange={(e) =>
                        updateRule(key, {
                          min_improvement_percent: parseFloat(e.target.value) || 0,
                        })
                      }
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Only notify when best difficulty rises by at least this percent
                    </p>
                  </div>
                )}

                {key === 'temperature_high' && rule.enabled && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 pl-0 sm:pl-11">
                    <div className="space-y-1.5">
                      <Label htmlFor={`rule-${key}-threshold-c`} className="text-xs">Threshold (°C)</Label>
                      <Input
id={`rule-${key}-threshold-c`}
                        type="number"
                        min={40}
                        max={120}
                        value={rule.threshold_c ?? 80}
                        onChange={(e) =>
                          updateRule(key, {
                            threshold_c: parseFloat(e.target.value) || 80,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`rule-${key}-duration-minutes`} className="text-xs">Duration (minutes)</Label>
                      <MinutesInput
                        id={`rule-${key}-duration-minutes`}
                        polls={rule.duration_polls ?? 2}
                        intervalMinutes={intervalMinutes}
                        minPolls={1}
                        maxPolls={20}
                        onPollsChange={(polls) => updateRule(key, { duration_polls: polls })}
                      />
                    </div>
                  </div>
                )}

                {key === 'expected_hashrate_drop' && rule.enabled && (
                  <div className="mt-4 max-w-xs pl-0 sm:pl-11 space-y-1.5">
                    <Label htmlFor={`rule-${key}-drop-percent-vs-expected`} className="text-xs">Drop percent vs expected</Label>
                    <Input
id={`rule-${key}-drop-percent-vs-expected`}
                      type="number"
                      min={5}
                      max={95}
                      value={rule.drop_percent ?? 30}
                      onChange={(e) =>
                        updateRule(key, {
                          drop_percent: parseFloat(e.target.value) || 30,
                        })
                      }
                    />
                  </div>
                )}

                {key === 'pool_down' && rule.enabled && (
                  <div className="mt-4 max-w-xs pl-0 sm:pl-11 space-y-1.5">
                    <Label htmlFor={`rule-${key}-stale-after-minutes`} className="text-xs">Stale after (minutes)</Label>
                    <Input
id={`rule-${key}-stale-after-minutes`}
                      type="number"
                      min={5}
                      max={1440}
                      value={rule.stale_minutes ?? 30}
                      onChange={(e) =>
                        updateRule(key, {
                          stale_minutes: parseInt(e.target.value, 10) || 30,
                        })
                      }
                    />
                  </div>
                )}

                {key === 'auto_restart' && rule.enabled && (
                  <p className="mt-3 pl-0 sm:pl-11 text-[11px] text-muted-foreground">
                    Runs after stagnation is detected. Supported on Bitaxe (HTTP restart) and Avalon
                    (cgminer reboot). Disable if you prefer alerts only.
                  </p>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-start">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            // Reset rules to API defaults by clearing local overrides structure
            const defaults = {}
            ALERT_ORDER.forEach((k) => {
              defaults[k] = {
                enabled: true,
                ...(k === 'hashrate_stagnation'
                  ? { threshold_collections: 3, tolerance_ghs: 0.1 }
                  : {}),
                ...(k === 'best_difficulty' ? { min_improvement_percent: 5 } : {}),
              }
            })
            setSettings({ ...settings, notification_rules: defaults })
          }}
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Reset alerts to defaults
        </Button>
      </div>
    </div>
  )
}

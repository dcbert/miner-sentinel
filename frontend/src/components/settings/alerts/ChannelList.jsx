import Panel from '@/components/layout/Panel'
import ChannelForm from '@/components/settings/alerts/ChannelForm'
import { CHANNELS, testRequest } from '@/components/settings/alerts/channels'
import StatusBadge from '@/components/status/StatusBadge'
import api from '@/lib/api'
import { channelsReady } from '@/lib/settings'
import { AlertTriangle, ChevronDown } from 'lucide-react'
import { useState } from 'react'

function channelState(key, settings, result) {
  if (result && !result.pending && !result.ok) return ['critical', 'Last test failed']
  const enabled = !!settings[`${key}_enabled`]
  const complete = channelsReady({ ...settings, [`${key}_enabled`]: true })[key]
  if (!complete) return [enabled ? 'warning' : 'disabled', 'Not set up']
  return enabled ? ['ok', 'On'] : ['disabled', 'Off']
}

export default function ChannelList({ settings, setSettings }) {
  const [open, setOpen] = useState(null)
  const [results, setResults] = useState({})
  const noChannel = !Object.values(channelsReady(settings)).some(Boolean)

  const runTest = async (key) => {
    const set = (result) => setResults((prev) => ({ ...prev, [key]: result }))
    set({ pending: true })
    try {
      const res = await api.post(...testRequest(key, settings))
      set({ ok: true, message: res.data?.message || 'Test sent successfully' })
    } catch (err) {
      set({ ok: false, message: err.response?.data?.error || err.response?.data?.detail || 'Test failed' })
    }
  }

  return (
    <Panel aria-labelledby="alerts-channels">
      <h2 id="alerts-channels" className="text-base font-semibold">Where to send alerts</h2>
      {noChannel && (
        <p className="mt-1 flex items-center gap-2 text-sm text-status-warning-fg">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span>No channel is on. Alerts are only saved in Activity.</span>
        </p>
      )}
      <ul className="mt-1">
        {CHANNELS.map((channel) => {
          const { key, name } = channel
          const expanded = open === key
          const [status, words] = channelState(key, settings, results[key])
          return (
            <li key={key} className="border-b last:border-0">
              <h3>
                <button
                  type="button"
                  className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-4 rounded-md px-2 text-left sm:min-h-10 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-expanded={expanded}
                  aria-controls={`alerts-panel-${key}`}
                  onClick={() => setOpen(expanded ? null : key)}
                >
                  <span className="w-24 shrink-0 font-medium sm:w-52">{name}</span>
                  <StatusBadge status={status}>{words}</StatusBadge>
                  <ChevronDown
                    className={`ml-auto h-4 w-4 shrink-0 text-muted-foreground ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden
                  />
                </button>
              </h3>
              <div id={`alerts-panel-${key}`} hidden={!expanded}>
                {expanded && (
                  <ChannelForm
                    channel={channel}
                    settings={settings}
                    setSettings={setSettings}
                    result={results[key]}
                    onTest={() => runTest(key)}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

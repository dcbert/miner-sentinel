/**
 * Alerts settings UI: delivery channels, per-event rules and timing.
 */
import ChannelList from '@/components/settings/alerts/ChannelList'
import EventList from '@/components/settings/alerts/EventList'
import WhenToSend from '@/components/settings/alerts/WhenToSend'

export default function NotificationsSettings({ settings, setSettings }) {
  const rules = settings.notification_rules || {}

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

  return (
    <div className="grid items-start gap-6 2xl:grid-cols-2">
      <div className="space-y-6">
      <ChannelList settings={settings} setSettings={setSettings} />
      <WhenToSend
        settings={settings}
        setSettings={setSettings}
        weekly={!!rules.weekly_summary?.enabled}
        onWeeklyChange={(enabled) => updateRule('weekly_summary', { enabled })}
      />
      </div>
      <EventList
        rules={rules}
        updateRule={updateRule}
        onReset={(defaults) => setSettings({ ...settings, notification_rules: defaults })}
        intervalMinutes={settings.polling_interval_minutes || 2}
      />
    </div>
  )
}

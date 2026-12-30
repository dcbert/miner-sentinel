import Panel from '@/components/layout/Panel'
import SettingRow from '@/components/layout/SettingRow'
import NumberInput from '@/components/settings/NumberInput'
import { LimitInput, RowSwitch } from '@/components/settings/alerts/inputs'

export default function WhenToSend({ settings, setSettings, weekly, onWeeklyChange }) {
  const quiet = !!settings.quiet_hours_enabled
  const time = (field, fallback, label) => (
    <LimitInput
      type="text"
      aria-label={label}
      value={settings[field] || fallback}
      disabled={!quiet}
      onChange={(e) => setSettings({ ...settings, [field]: e.target.value })}
    />
  )

  return (
    <Panel aria-labelledby="alerts-when">
      <h2 id="alerts-when" className="border-b pb-1 text-base font-semibold">When</h2>
      <SettingRow
        inline
        className="py-1 sm:py-0.5"
        htmlFor="alerts-quiet"
        label="Quiet hours"
        hint={
          <span id="alerts-quiet-text">
            Only critical alerts from
            {time('quiet_hours_start', '22:00', 'Quiet hours start (HH:MM)')}
            to
            {time('quiet_hours_end', '07:00', 'Quiet hours end (HH:MM)')}
            (server time).
          </span>
        }
      >
        <RowSwitch
          id="alerts-quiet"
          aria-describedby="alerts-quiet-text"
          checked={quiet}
          onCheckedChange={(checked) => setSettings({ ...settings, quiet_hours_enabled: checked })}
        />
      </SettingRow>
      <SettingRow
        inline
        className="py-1 sm:py-0.5"
        label="Repeat"
        hint={
          <span>
            Again after
            <NumberInput
              as={LimitInput}
              aria-label="Repeat an open problem after, in minutes"
              min={5}
              max={1440}
              value={settings.alert_repeat_minutes ?? 60}
              parse={(v) => parseInt(v, 10)}
              fallback={60}
              onValue={(alert_repeat_minutes) => setSettings({ ...settings, alert_repeat_minutes })}
            />
            min while a problem is open.
          </span>
        }
      />
      <SettingRow
        inline
        className="py-1 sm:py-0.5"
        htmlFor="alerts-weekly"
        label="Weekly summary"
        hint={
          <span id="alerts-weekly-text">
            Hashrate, uptime, best share and energy cost, once a week.
          </span>
        }
      >
        <RowSwitch id="alerts-weekly" aria-describedby="alerts-weekly-text" checked={weekly} onCheckedChange={onWeeklyChange} />
      </SettingRow>
    </Panel>
  )
}

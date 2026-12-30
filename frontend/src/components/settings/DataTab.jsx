import SettingRow from '@/components/layout/SettingRow'
import CollectorState from '@/components/settings/CollectorState'
import ManualPoll from '@/components/settings/ManualPoll'
import NumberInput from '@/components/settings/NumberInput'
import Section from '@/components/settings/Section'
import { Input } from '@/components/ui/input'
import { Select, SelectOption } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { formatRelativeTime, formatTime } from '@/lib/formatters'

function NumberRow({ id, label, hint, unit, value, onValue, parse = (v) => parseInt(v, 10), fallback, ...props }) {
  return (
    <SettingRow htmlFor={id} label={label} hint={hint}>
      <NumberInput
        id={id}
        type="number"
        inputMode={props.step ? 'decimal' : 'numeric'}
        className="w-24 text-right tabular-metrics"
        value={value}
        parse={parse}
        fallback={fallback}
        onValue={onValue}
        {...props}
      />
      {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
    </SettingRow>
  )
}

function SwitchRow({ id, label, hint, checked, onChange }) {
  return (
    <SettingRow htmlFor={id} label={label} hint={hint}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </SettingRow>
  )
}

function SecondRate({ settings, onChange }) {
  const time = (field, label) => (
    <Input
      type="time"
      aria-label={label}
      className="w-28 tabular-metrics"
      value={settings[field]}
      onChange={(e) => e.target.value && onChange({ [field]: e.target.value })}
    />
  )
  return (
    <SettingRow label="Second price per kWh" hint="Between these two times, in your local time">
      <NumberInput
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        aria-label="Second price per kWh"
        className="w-24 text-right tabular-metrics"
        fallback={0}
        value={settings.energy_second_rate}
        onValue={(energy_second_rate) => onChange({ energy_second_rate })}
      />
      {time('energy_second_rate_start', 'Second price starts')}
      <span className="text-sm text-muted-foreground">to</span>
      {time('energy_second_rate_end', 'Second price ends')}
    </SettingRow>
  )
}

/** `settings` is null until they are loaded; `fallback` then stands in for their rows. */
export default function DataTab({ settings, onChange, fallback, collector, onPolled }) {
  const times = [
    collector?.last_success_at && `Last success ${formatRelativeTime(collector.last_success_at)}`,
    collector?.next_run && `Next run ${formatTime(collector.next_run)}`,
  ].filter(Boolean)

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Section title="Data collector">
        <SettingRow
          label="Status"
          hint={times.join(' · ')}
          below={
            collector?.last_error && (
              <p className="mt-2 break-words text-sm text-status-warning-fg">Last error: {collector.last_error}</p>
            )
          }
        >
          <CollectorState collector={collector} />
        </SettingRow>
        <ManualPoll onFinished={onPolled} />
        {settings && (
          <>
            <NumberRow
              id="polling_interval"
              label="Polling interval"
              hint="How often the miners are read. 1 or 2 minutes is good at home."
              unit="minutes"
              min="1"
              max="60"
              fallback={15}
              value={settings.polling_interval_minutes}
              onValue={(polling_interval_minutes) => onChange({ polling_interval_minutes })}
            />
            <NumberRow
              id="device_check_interval"
              label="Look for changed miners every"
              hint="How soon the collector sees a new or edited miner"
              unit="minutes"
              min="1"
              max="30"
              fallback={5}
              value={settings.device_check_interval_minutes}
              onValue={(device_check_interval_minutes) => onChange({ device_check_interval_minutes })}
            />
            <SwitchRow
              id="firmware_check_enabled"
              label="Check for firmware updates"
              hint="Asks api.github.com every 12 hours. Miners are never updated automatically."
              checked={settings.firmware_check_enabled}
              onChange={(firmware_check_enabled) => onChange({ firmware_check_enabled })}
            />
          </>
        )}
      </Section>

      {!settings && fallback}

      {settings && (
        <div className="space-y-6">
          <Section title="History">
            <NumberRow
              id="metrics_retention"
              label="Keep history for (days)"
              hint="0 = keep forever"
              min="0"
              max="3650"
              fallback={0}
              value={settings.metrics_retention_days}
              onValue={(metrics_retention_days) => onChange({ metrics_retention_days })}
            />
            <NumberRow
              id="alert_retention"
              label="Keep resolved alerts for (days)"
              hint="0 = keep forever. Open alerts are never removed."
              min="0"
              max="3650"
              fallback={0}
              value={settings.alert_retention_days}
              onValue={(alert_retention_days) => onChange({ alert_retention_days })}
            />
          </Section>

          <Section title="Costs">
            <SettingRow htmlFor="energy_rate" label="Electricity price" hint="What you pay for one kWh">
              <NumberInput
                id="energy_rate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="w-24 text-right tabular-metrics"
                value={settings.energy_rate}
                fallback={0}
                onValue={(energy_rate) => onChange({ energy_rate })}
              />
              <div className="w-24">
                <Select
                  aria-label="Currency"
                  value={settings.energy_currency}
                  onValueChange={(energy_currency) => onChange({ energy_currency })}
                >
                  <SelectOption value="USD">USD</SelectOption>
                  <SelectOption value="EUR">EUR</SelectOption>
                  <SelectOption value="GBP">GBP</SelectOption>
                  <SelectOption value="CHF">CHF</SelectOption>
                </Select>
              </div>
              <span className="text-sm text-muted-foreground">per kWh</span>
            </SettingRow>
            <SwitchRow
              id="energy_second_rate_enabled"
              label="Second price"
              hint="For a part of the day, such as a night price"
              checked={settings.energy_second_rate_enabled}
              onChange={(energy_second_rate_enabled) => onChange({ energy_second_rate_enabled })}
            />
            {settings.energy_second_rate_enabled && <SecondRate settings={settings} onChange={onChange} />}
            <SwitchRow
              id="show_revenue_stats"
              label="Show revenue statistics"
              hint="Estimated earnings. Turn off for solo mining."
              checked={settings.show_revenue_stats}
              onChange={(show_revenue_stats) => onChange({ show_revenue_stats })}
            />
          </Section>
        </div>
      )}
    </div>
  )
}

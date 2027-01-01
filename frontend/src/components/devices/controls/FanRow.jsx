import { useState } from 'react'

import SettingRow from '@/components/layout/SettingRow'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import { formatNumber } from '@/lib/formatters'

import RowActions, { TOUCH } from './RowActions'

const DEFAULT_PERCENT = 80

function describeFan({ mode, percent, rpm }) {
  const speed = rpm > 0 ? `${formatNumber(rpm)} rpm` : null
  const pct = percent != null ? `${percent}%` : null
  if (mode === 'auto') return ['Automatic', pct && `now ${pct}`, speed].filter(Boolean).join(', ')
  if (mode === 'fixed') return [pct ? `Fixed at ${pct}` : 'Fixed speed', speed].filter(Boolean).join(', ')
  return pct || speed ? [pct, speed, 'mode not reported'].filter(Boolean).join(', ') : 'Not reported by the miner'
}

export default function FanRow({ current, min, disabled, onApply }) {
  const [draft, setDraft] = useState(null)
  const clamp = (n) => Math.max(min, Math.min(100, n))
  const basePercent = clamp(current.percent ?? DEFAULT_PERCENT)
  const mode = draft?.mode ?? current.mode ?? ''
  const percent = clamp(draft?.percent ?? basePercent)
  const changed = !!draft && (mode !== (current.mode ?? '') || (mode === 'fixed' && percent !== basePercent))

  async function apply() {
    const params = mode === 'auto' ? { auto: true } : { auto: false, percent }
    if (await onApply(params)) setDraft(null)
  }

  return (
    <SettingRow
      label="Fan"
      htmlFor="fan-mode"
      hint={describeFan(current)}
      below={mode === 'fixed' && (
        <div className="mt-2 max-w-md space-y-1 sm:ml-auto">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="fan-pct">Fan speed</Label>
            <span className="text-sm tabular-nums">{percent}%</span>
          </div>
          <input
            id="fan-pct"
            type="range"
            min={min}
            max={100}
            step={1}
            value={percent}
            disabled={disabled}
            onChange={(e) => setDraft({ mode: 'fixed', percent: parseInt(e.target.value, 10) || min })}
            className="h-11 w-full cursor-pointer accent-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:h-6"
          />
          <div className="flex justify-between text-sm tabular-nums text-muted-foreground">
            <span>{min}%</span>
            <span>100%</span>
          </div>
        </div>
      )}
    >
      <div className="w-44">
        <Select
          id="fan-mode"
          className={TOUCH}
          value={mode}
          disabled={disabled}
          onValueChange={(v) => setDraft({ mode: v, percent })}
        >
          {!current.mode && <SelectOption value="" disabled>Choose a mode…</SelectOption>}
          <SelectOption value="auto">Automatic</SelectOption>
          <SelectOption value="fixed">Fixed speed</SelectOption>
        </Select>
      </div>
      <RowActions changed={changed} name="fan" disabled={disabled} onApply={apply} onCancel={() => setDraft(null)} />
    </SettingRow>
  )
}

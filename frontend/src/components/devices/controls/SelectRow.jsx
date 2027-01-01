import { useState } from 'react'

import SettingRow from '@/components/layout/SettingRow'
import { Select, SelectOption } from '@/components/ui/select'

import RowActions, { TOUCH } from './RowActions'

/**
 * A setting picked from a fixed list. `onApply` asks for confirmation and calls
 * `done` only after the miner took the value, so a refused choice stays visible.
 */
export default function SelectRow({
  id, label, name, hint, options, current, placeholder, disabled, onApply, actions, below,
}) {
  const [draft, setDraft] = useState(null)
  const base = options && current != null ? String(current) : ''
  const value = draft ?? (options?.some((o) => String(o.value) === base) ? base : '')
  const changed = draft != null && draft !== base
  const numeric = typeof options?.[0]?.value === 'number'

  return (
    <SettingRow label={label} htmlFor={options ? id : undefined} hint={hint} below={below}>
      {actions}
      {options && (
        <div className="w-44">
          <Select id={id} className={TOUCH} value={value} disabled={disabled} onValueChange={(v) => setDraft(v === base ? null : v)}>
            <SelectOption value="" disabled>{placeholder}</SelectOption>
            {options.map((o) => (
              <SelectOption key={o.value} value={String(o.value)}>{o.label}</SelectOption>
            ))}
          </Select>
        </div>
      )}
      <RowActions
        changed={changed}
        name={name}
        disabled={disabled}
        onApply={() => onApply(numeric ? Number(draft) : draft, () => setDraft(null))}
        onCancel={() => setDraft(null)}
      />
    </SettingRow>
  )
}

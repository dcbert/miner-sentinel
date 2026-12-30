import { Input } from '@/components/ui/input'
import { useState } from 'react'

/** A number field that keeps the typed text; `fallback` is used only when it is left without a number. */
export default function NumberInput({ as: Field = Input, value, onValue, fallback, parse = parseFloat, ...props }) {
  const [draft, setDraft] = useState(null)
  return (
    <Field
      {...props}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value)
        const number = parse(e.target.value)
        if (Number.isFinite(number)) onValue(number)
      }}
      onBlur={() => {
        if (draft !== null && !Number.isFinite(parse(draft))) onValue(fallback)
        setDraft(null)
      }}
    />
  )
}

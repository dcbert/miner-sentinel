import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import { firmwareOptions } from '@/lib/devices'

/** Firmware of a make that can run more than one; nothing for the other makes. */
export default function FirmwareSelect({ id, make, value, onChange }) {
  const options = firmwareOptions(make)
  if (options.length === 0) return null
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>Firmware</Label>
      <Select id={id} value={value} onValueChange={onChange} aria-describedby={`${id}-hint`}>
        {options.map((o) => (
          <SelectOption key={o.protocol} value={o.protocol}>{o.label}</SelectOption>
        ))}
      </Select>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">The connection test detects it.</p>
    </div>
  )
}

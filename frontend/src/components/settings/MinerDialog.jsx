import { ConnectionTest, useConnectionTest } from '@/components/devices/ConnectionTest'
import FirmwareSelect from '@/components/devices/FirmwareSelect'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import {
  clearFieldErrors,
  defaultProtocol,
  mapDeviceApiErrors,
  slugifyDeviceId,
  SUPPORTED_MAKES,
  validateDeviceForm,
} from '@/lib/devices'
import { useState } from 'react'

const FOCUS_ORDER = ['device_name', 'device_id', 'ip_address']

function TextField({ id, label, error, hint, ...props }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={error ? 'border-destructive' : undefined}
        {...props}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-status-critical-fg">
          {error}
        </p>
      )}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Add (no `device`) or edit a miner. Mount it only while open. */
export default function MinerDialog({ device, onClose, onSaved }) {
  const adding = !device
  const [form, setForm] = useState({
    device_id: device?.device_id || '',
    device_name: device?.device_name || '',
    make: device?.make || 'bitaxe',
    protocol: defaultProtocol(device?.make) && device.protocol,
    ip_address: device?.ip_address || '',
    is_active: device ? device.is_active : true,
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [idEdited, setIdEdited] = useState(!adding)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [savedProtocol] = useState(form.protocol)
  const connection = useConnectionTest({
    open: true,
    make: form.make,
    ip_address: form.ip_address,
    port: form.protocol === savedProtocol ? device?.port || null : null,
    protocol: form.protocol,
    onProtocol: (protocol) => setForm((prev) => ({ ...prev, protocol })),
  })

  const showErrors = (errors) => {
    setFieldErrors(errors)
    if (errors.device_id) setAdvancedOpen(true)
    const first = FOCUS_ORDER.find((f) => errors[f])
    if (first) setTimeout(() => document.getElementById(first)?.focus(), 0)
  }

  const save = async (event) => {
    event.preventDefault()
    // A name in a non-Latin script gives no ID
    const values = idEdited || form.device_id ? form : { ...form, device_id: slugifyDeviceId(form.ip_address) }
    const clientErrors = validateDeviceForm(values)
    setFormError(null)
    showErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) return
    const needsTest = adding || form.ip_address !== device.ip_address || form.protocol !== savedProtocol
    let protocol = form.protocol
    if (needsTest && !connection.failed) {
      const tested = await connection.run()
      if (!tested?.ok) return
      protocol = protocol && (tested.protocol || protocol)
    }
    try {
      const payload = {
        device_id: values.device_id,
        device_name: form.device_name,
        make: form.make,
        ip_address: form.ip_address,
        is_active: form.is_active,
        ...(protocol && { protocol }),
      }
      if (adding) await api.post('/api/devices/', payload)
      else await api.patch(`/api/devices/${device.id}/`, payload)
      toast({ title: `${form.device_name} ${adding ? 'added' : 'saved'}` })
      onSaved()
    } catch (err) {
      console.error('Error saving device:', err)
      const data = err.response?.data
      const mapped = mapDeviceApiErrors(data)
      if (Object.keys(mapped).length > 0) {
        showErrors(mapped)
      } else {
        setFormError(
          data?.detail ||
          (data && typeof data === 'object' ? JSON.stringify(data) : null) ||
          'Failed to save the miner',
        )
      }
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{adding ? 'Add miner' : 'Edit miner'}</DialogTitle>
          <DialogDescription>
            {adding ? 'The miner must be on your local network.' : 'Make and ID cannot be changed.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={save} noValidate>
          <div className="grid gap-4 py-4">
            {formError && (
              <p role="alert" className="break-words text-sm text-status-critical-fg">{formError}</p>
            )}
            <div className={form.protocol ? 'grid gap-4 sm:grid-cols-2' : 'grid'}>
              <div className="grid content-start gap-2">
                <Label htmlFor="make">Make</Label>
                <Select
                  id="make"
                  value={form.make}
                  onValueChange={(make) => setForm({ ...form, make, protocol: defaultProtocol(make) })}
                  disabled={!adding}
                >
                  {SUPPORTED_MAKES.map((m) => (
                    <SelectOption key={m.value} value={m.value}>{m.label}</SelectOption>
                  ))}
                </Select>
              </div>
              <FirmwareSelect
                id="firmware"
                make={form.make}
                value={form.protocol}
                onChange={(protocol) => setForm({ ...form, protocol })}
              />
            </div>

            <TextField
              id="device_name"
              label="Name"
              placeholder="e.g., Living room"
              value={form.device_name}
              error={fieldErrors.device_name}
              onChange={(e) => {
                const device_name = e.target.value
                setForm({
                  ...form,
                  device_name,
                  ...(idEdited ? {} : { device_id: slugifyDeviceId(device_name) }),
                })
                setFieldErrors((prev) => clearFieldErrors(prev, idEdited ? ['device_name'] : ['device_name', 'device_id']))
              }}
            />

            <div className="grid gap-2">
              <TextField
                id="ip_address"
                label="IP address"
                placeholder="e.g., 192.168.1.100"
                value={form.ip_address}
                error={fieldErrors.ip_address}
                onChange={(e) => {
                  setForm({ ...form, ip_address: e.target.value })
                  setFieldErrors((prev) => clearFieldErrors(prev, ['ip_address']))
                }}
              />
              <ConnectionTest test={connection} disabled={!form.ip_address.trim()} />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="device_active">Active</Label>
                <p className="text-sm text-muted-foreground">Collect data from this miner</p>
              </div>
              <Switch
                id="device_active"
                aria-label="Active"
                checked={form.is_active}
                onCheckedChange={(is_active) => setForm({ ...form, is_active })}
              />
            </div>

            <details open={advancedOpen} onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}>
              <summary className="cursor-pointer rounded-sm text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Advanced
              </summary>
              <div className="pt-3">
                <TextField
                  id="device_id"
                  label="Miner ID"
                  placeholder="e.g., living-room"
                  value={form.device_id}
                  error={fieldErrors.device_id}
                  hint="Filled in from the name. Must be unique within its make."
                  disabled={!adding}
                  onChange={(e) => {
                    setIdEdited(true)
                    setForm({ ...form, device_id: e.target.value })
                    setFieldErrors((prev) => clearFieldErrors(prev, ['device_id']))
                  }}
                />
              </div>
            </details>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={connection.testing}>
              {connection.failed
                ? (adding ? 'Add anyway' : 'Save anyway')
                : (adding ? 'Add miner' : 'Save changes')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

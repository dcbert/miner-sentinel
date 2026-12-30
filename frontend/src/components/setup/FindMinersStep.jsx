import { ConnectionTest, useConnectionTest } from '@/components/devices/ConnectionTest'
import FirmwareSelect from '@/components/devices/FirmwareSelect'
import MakeBadge from '@/components/devices/MakeBadge'
import { suggestSubnet } from '@/components/setup/setupState'
import StepError from '@/components/setup/StepError'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectOption } from '@/components/ui/select'
import api from '@/lib/api'
import {
  defaultProtocol,
  mapDeviceApiErrors,
  slugifyDeviceId,
  SUPPORTED_MAKES,
  validateDeviceForm,
} from '@/lib/devices'
import { Radar } from 'lucide-react'
import { useState } from 'react'

const EMPTY_FORM = { make: 'bitaxe', device_name: '', ip_address: '' }

export default function FindMinersStep({ devices, onAdded, onNext }) {
  const [suggested] = useState(() => suggestSubnet(window.location.hostname))
  const [subnet, setSubnet] = useState(suggested)
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState(null)
  const connection = useConnectionTest({
    open: true,
    make: form.make,
    ip_address: form.ip_address,
    protocol: form.protocol,
    onProtocol: (protocol) => setForm((prev) => ({ ...prev, protocol })),
  })

  const registeredIps = new Set(devices.map((d) => d.ip_address))

  const scan = async (e) => {
    e.preventDefault()
    const cidr = subnet.trim()
    if (!cidr) {
      setError('Enter the subnet of your miners, for example 192.168.1.0/24.')
      return
    }
    setError(null)
    setFound(null)
    setScanning(true)
    try {
      const res = await api.post('/api/devices/discover/', { cidr })
      setFound(res.data?.devices || [])
    } catch (err) {
      setError(err.response?.data?.error || 'The network scan failed.')
    } finally {
      setScanning(false)
    }
  }

  const addDevice = async (payload) => {
    setError(null)
    try {
      await api.post('/api/devices/', { ...payload, is_active: true })
      await onAdded()
      return true
    } catch (err) {
      const data = err.response?.data
      setError(
        Object.values(mapDeviceApiErrors(data)).join(' ') || data?.detail || 'Could not add the miner.',
      )
      return false
    }
  }

  const addByIp = async (e) => {
    e.preventDefault()
    const ip = form.ip_address.trim()
    const name = form.device_name.trim() || ip
    const payload = {
      make: form.make,
      device_name: name,
      device_id: slugifyDeviceId(name) || slugifyDeviceId(ip),
      ip_address: ip,
    }
    const errors = validateDeviceForm(payload)
    if (errors.ip_address) {
      setError(errors.ip_address)
      return
    }
    if (!connection.failed) {
      const tested = connection.result || (await connection.run())
      if (!tested?.ok) return
      if (form.protocol) payload.protocol = tested.protocol || form.protocol
    } else if (form.protocol) {
      payload.protocol = form.protocol
    }
    if (await addDevice(payload)) setForm(EMPTY_FORM)
  }

  return (
    <>
      <StepError message={error} />

      <form onSubmit={scan} className="space-y-2">
        <Label htmlFor="setup_subnet">Subnet to scan</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="setup_subnet"
            value={subnet}
            onChange={(e) => setSubnet(e.target.value)}
            placeholder="192.168.1.0/24"
          />
          <Button type="submit" variant="outline" disabled={scanning}>
            <Radar className={`mr-2 h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning…' : 'Scan network'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {suggested
            ? 'Suggested from the address you use to open MinerSentinel. Change it if your miners are on another network.'
            : 'MinerSentinel cannot detect your network. Your router or a miner screen shows the miner IP address: for 192.168.1.50, enter 192.168.1.0/24.'}
        </p>
      </form>

      {found && found.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No miners found. Check the subnet, or add the miner by its IP address below. NerdNOS miners are not found by a scan.
        </p>
      )}
      {found?.length > 0 && (
        <div className="divide-y">
        {found?.map((item) => (
          <div
            key={`${item.make}-${item.ip_address}`}
            className="flex items-center justify-between gap-2 py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{item.suggested_name || item.ip_address}</p>
              <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                {item.ip_address} <MakeBadge make={item.make} />
              </p>
            </div>
            {item.already_registered || registeredIps.has(item.ip_address) ? (
              <Badge variant="neutral">Added</Badge>
            ) : (
              <Button
                size="sm"
                variant="outline"
                aria-label={`Add ${item.suggested_name || item.ip_address}`}
                onClick={() =>
                  addDevice({
                    make: item.make,
                    device_name: item.suggested_name || item.ip_address,
                    device_id: item.suggested_device_id || item.ip_address.replace(/\./g, '-'),
                    ip_address: item.ip_address,
                    port: item.port,
                    protocol: item.protocol,
                  })
                }
              >
                Add
              </Button>
            )}
          </div>
        ))}
        </div>
      )}

      <form onSubmit={addByIp} className="space-y-3 border-t pt-4">
        <p className="text-sm font-medium">Or add one by IP address</p>
        <div className={`grid gap-3 ${form.protocol ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          <div className="space-y-2">
            <Label htmlFor="setup_make">Make</Label>
            <Select id="setup_make" value={form.make} onValueChange={(make) => setForm({ ...form, make, protocol: defaultProtocol(make) })}>
              {SUPPORTED_MAKES.map((m) => (
                <SelectOption key={m.value} value={m.value}>{m.label}</SelectOption>
              ))}
            </Select>
          </div>
          <FirmwareSelect
            id="setup_firmware"
            make={form.make}
            value={form.protocol}
            onChange={(protocol) => setForm({ ...form, protocol })}
          />
          <div className="space-y-2">
            <Label htmlFor="setup_ip">IP address</Label>
            <Input
              id="setup_ip"
              value={form.ip_address}
              onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
              placeholder="192.168.1.100"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="setup_name">Name (optional)</Label>
            <Input
              id="setup_name"
              value={form.device_name}
              onChange={(e) => setForm({ ...form, device_name: e.target.value })}
              placeholder="living-room"
            />
          </div>
        </div>
        <ConnectionTest test={connection} disabled={!form.ip_address.trim()} />
        <Button type="submit" variant="outline" disabled={connection.testing}>
          {connection.failed ? 'Add anyway' : 'Add miner'}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <p className="text-sm text-muted-foreground">
          {devices.length} miner{devices.length === 1 ? '' : 's'} added
        </p>
        <Button onClick={onNext} disabled={devices.length === 0}>Continue</Button>
      </div>
    </>
  )
}

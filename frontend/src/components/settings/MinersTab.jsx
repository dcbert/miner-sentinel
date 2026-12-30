import MakeBadge from '@/components/devices/MakeBadge'
import DiscoverMiners from '@/components/settings/DiscoverMiners'
import MinerDialog from '@/components/settings/MinerDialog'
import Section from '@/components/settings/Section'
import SetupGuideButton from '@/components/setup/SetupGuideButton'
import StatusIndicator from '@/components/status/StatusIndicator'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { deviceDetailPath, deviceStatusLabel, getDeviceStatus, makeLabel, SUPPORTED_MAKES } from '@/lib/devices'
import { formatRelativeTime } from '@/lib/formatters'
import { cn, touchTarget } from '@/lib/utils'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

const DOT = { online: 'online', stale: 'stale', inactive: 'unknown', offline: 'offline' }

const makeSummary = (devices) =>
  SUPPORTED_MAKES.map((m) => [devices.filter((d) => d.make === m.value).length, makeLabel(m.value)])
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(', ')

function MinerRow({ device, onEdit, onDelete }) {
  const status = getDeviceStatus(device)
  return (
    <li className="flex items-center gap-2 border-b py-3 last:border-0">
      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_11rem] lg:items-center">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to={deviceDetailPath(device.make, device.device_id)}
              className={cn('min-w-0 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring', touchTarget)}
            >
              <span className="block truncate">{device.device_name}</span>
            </Link>
            <MakeBadge make={device.make} className="shrink-0" />
          </div>
          <p className="break-all font-mono text-sm text-muted-foreground">
            {device.ip_address} · {device.device_id}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <StatusIndicator status={DOT[status] || 'unknown'} pulse={false} showLabel label={deviceStatusLabel(status)} />
          <span className="text-xs text-muted-foreground">
            {device.last_seen_at ? `seen ${formatRelativeTime(device.last_seen_at)}` : 'never seen'}
          </span>
        </div>
      </div>
      <div className="flex shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 sm:h-10 sm:w-10"
          onClick={() => onEdit(device)}
          title="Edit miner"
          aria-label={`Edit ${device.device_name}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 text-status-critical-fg hover:text-status-critical-fg sm:h-10 sm:w-10"
          onClick={() => onDelete(device)}
          title="Delete miner"
          aria-label={`Delete ${device.device_name}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  )
}

function DeleteDialog({ device, onClose, onDeleted }) {
  const [error, setError] = useState(null)

  const remove = async () => {
    setError(null)
    try {
      await api.delete(`/api/devices/${device.id}/`)
      toast({ title: `${device.device_name} deleted` })
      onDeleted()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete the miner')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {device.device_name}?</DialogTitle>
          <DialogDescription>
            All history of this miner is deleted too. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-status-critical-fg">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={remove}>Delete miner</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function MinersTab({ devices, onReload }) {
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const exportInventory = async () => {
    try {
      const res = await api.get('/api/export/inventory.csv', { params: { alerts: true }, responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = 'minersentinel-inventory.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast({ title: 'Export failed', variant: 'destructive' })
    }
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Section
        title={devices.length === 0 ? 'Miners' : devices.length === 1 ? '1 miner' : `${devices.length} miners`}
        description={makeSummary(devices)}
        actions={
          <>
            <Button onClick={() => setEditing({ device: null })}>Add miner</Button>
            <Button variant="ghost" onClick={exportInventory}>Export CSV</Button>
            <SetupGuideButton variant="ghost" icon={false} className="w-auto" />
          </>
        }
      >
        {devices.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No miners yet. Add one, or search your network below.
          </p>
        ) : (
          <ul>
            {devices.map((device) => (
              <MinerRow
                key={`${device.make}-${device.device_id}`}
                device={device}
                onEdit={(d) => setEditing({ device: d })}
                onDelete={setDeleting}
              />
            ))}
          </ul>
        )}
      </Section>

      <DiscoverMiners onAdded={onReload} />

      {editing && (
        <MinerDialog
          device={editing.device}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onReload()
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          device={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null)
            onReload()
          }}
        />
      )}
    </div>
  )
}

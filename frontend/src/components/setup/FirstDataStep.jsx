import StatusIndicator from '@/components/status/StatusIndicator'
import { Button } from '@/components/ui/button'
import { deviceStatusLabel, getDeviceStatus } from '@/lib/devices'
import { useEffect } from 'react'

const DOT = { online: 'online', stale: 'stale', offline: 'offline', inactive: 'unknown' }

export default function FirstDataStep({ devices, onRefresh, onDone }) {
  const waiting = devices.some((d) => d.is_active !== false && !d.last_seen_at && !d.error_message)

  useEffect(() => {
    onRefresh()
    const interval = setInterval(onRefresh, 5000)
    return () => clearInterval(interval)
  }, [onRefresh])

  return (
    <>
      <ul className="divide-y">
        {devices.map((device) => {
          const status = getDeviceStatus(device)
          const pending = !device.last_seen_at && !device.error_message && device.is_active !== false
          return (
            <li key={device.id} className="flex items-center justify-between gap-2 py-3">
              <span className="truncate text-sm font-medium">{device.device_name}</span>
              <StatusIndicator
                status={pending ? 'unknown' : DOT[status] || 'unknown'}
                showLabel
                label={pending ? 'Waiting for data' : deviceStatusLabel(status)}
              />
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        {waiting
          ? 'This can take a minute. You can open the dashboard now.'
          : 'You can open this guide again from Settings.'}
      </p>
      <div className="flex justify-end">
        <Button onClick={onDone}>Open dashboard</Button>
      </div>
    </>
  )
}

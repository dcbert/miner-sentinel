import DeviceMenu from '@/components/devices/DeviceMenu'
import { UpdateMarker } from '@/components/devices/FirmwareStatus'
import MakeBadge from '@/components/devices/MakeBadge'
import StatusBadge from '@/components/status/StatusBadge'
import { deviceStatusLabel, getDeviceStatus } from '@/lib/devices'
import { hasFirmwareUpdate } from '@/lib/firmware'
import { formatTimestamp } from '@/lib/formatters'
import { Link } from 'react-router-dom'

const BADGE_STATUS = { online: 'online', stale: 'stale', inactive: 'unknown' }

// Only miners read over HTTP are known to serve a web page
const webPage = (device) => (device.protocol?.startsWith('http') && device.ip_address ? `http://${device.ip_address}` : null)

export default function DeviceHeader({ device, make, deviceId, firmware, version, lastReading, onRefresh, refreshing }) {
  const status = getDeviceStatus(device)

  return (
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-2">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold tracking-tight">
          <Link
            to="/mining"
            className="relative rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-2"
          >
            Mining
          </Link>
          <span aria-hidden className="text-muted-foreground">/</span>
          <h1 className="min-w-0 break-words">{device.device_name}</h1>
        </nav>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <StatusBadge status={BADGE_STATUS[status] || 'offline'} pulse={status === 'online'}>
            {deviceStatusLabel(status)}
          </StatusBadge>
          <MakeBadge make={make} />
          {device.ip_address && <span className="font-mono">{device.ip_address}</span>}
          {version && (
            <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
              <span className="min-w-0 break-all">
                Firmware <span className="font-mono">{version}</span>
              </span>
              <UpdateMarker entry={firmware} />
            </span>
          )}
          {lastReading && <span>Last reading {formatTimestamp(lastReading)}</span>}
        </div>
      </div>
      <DeviceMenu
        make={make}
        deviceId={deviceId}
        onRefresh={onRefresh}
        refreshing={refreshing}
        webUrl={webPage(device)}
        releaseUrl={hasFirmwareUpdate(firmware) ? firmware.release_url : null}
      />
    </header>
  )
}

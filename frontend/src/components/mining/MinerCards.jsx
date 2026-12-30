import { UpdateMarker } from '@/components/devices/FirmwareStatus'
import MakeBadge from '@/components/devices/MakeBadge'
import Sparkline from '@/components/miners/Sparkline'
import StatusIndicator from '@/components/status/StatusIndicator'
import { deviceDetailPath, deviceStatusLabel, getDeviceAvailability, getDeviceStatus } from '@/lib/devices'
import { formatHashrate, formatNumber, formatPower, formatTemp } from '@/lib/formatters'
import { temperatureClass } from '@/lib/temperature'
import { cn } from '@/lib/utils'
import { Link } from 'react-router-dom'

const DOT = { online: 'online', stale: 'stale', inactive: 'unknown', offline: 'offline', unknown: 'unknown' }

function MinerCard({ miner, temperatureLimit, firmware }) {
  const status = getDeviceStatus(miner)
  const { isOffline, isDisabled, label, reason } = getDeviceAvailability(miner)
  const statusText = label || deviceStatusLabel(status)
  return (
    <li className="relative flex flex-col gap-3 rounded-lg border p-4 hover:bg-muted/50">
      <div>
        <Link
          to={deviceDetailPath(miner.make, miner.device_id)}
          className="break-words rounded-sm text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {miner.name}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-2">
            <StatusIndicator status={DOT[status]} pulse={false} aria-label={statusText} />
            <span className={isOffline ? 'text-status-critical-fg' : 'text-muted-foreground'}>{statusText}</span>
          </span>
          <MakeBadge make={miner.make} />
          <UpdateMarker entry={firmware} />
        </div>
      </div>
      {isOffline || isDisabled ? (
        <div className="text-sm text-muted-foreground">
          {isOffline && miner.hashrate_ghs != null && <p>last {formatHashrate(miner.hashrate_ghs)}</p>}
          {reason && (
            <p className="truncate" title={reason}>
              {reason}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <p className="text-xl font-semibold tabular-metrics">{formatHashrate(miner.hashrate_ghs)}</p>
            <Sparkline values={miner.sparkline} />
          </div>
          <dl className="flex flex-wrap gap-x-4 text-sm tabular-metrics">
            <div>
              <dt className="sr-only">Temperature</dt>
              <dd className={cn(temperatureClass(miner.temperature_c, temperatureLimit))}>
                {formatTemp(miner.temperature_c)}
              </dd>
            </div>
            <div>
              <dt className="sr-only">Power</dt>
              <dd>{formatPower(miner.power_watts)}</dd>
            </div>
            <div className="ml-auto flex gap-1 text-muted-foreground">
              <dt>Shares</dt>
              <dd>{formatNumber(miner.shares_accepted)}</dd>
            </div>
          </dl>
        </>
      )}
    </li>
  )
}

export default function MinerCards({ miners, temperatureLimit, firmwareOf }) {
  return (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
      {miners.map((miner) => (
        <MinerCard key={miner.id} miner={miner} temperatureLimit={temperatureLimit} firmware={firmwareOf(miner)} />
      ))}
    </ul>
  )
}

import MakeBadge from '@/components/devices/MakeBadge'
import Sparkline from '@/components/miners/Sparkline'
import StatusIndicator from '@/components/status/StatusIndicator'
import { deviceDetailPath, deviceStatusLabel, getDeviceAvailability, getDeviceStatus } from '@/lib/devices'
import { MISSING, formatEfficiency, formatHashrate, formatPower, formatTemp } from '@/lib/formatters'
import { temperatureClass, temperatureTone } from '@/lib/temperature'
import { cn } from '@/lib/utils'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Link } from 'react-router-dom'

const DOT = { online: 'online', stale: 'stale', inactive: 'unknown', offline: 'offline', unknown: 'unknown' }

export const vsExpected = (miner) =>
  miner.hashrate_ghs != null && miner.expected_hashrate_ghs > 0
    ? (miner.hashrate_ghs / miner.expected_hashrate_ghs - 1) * 100
    : null

const formatDelta = (percent) =>
  percent == null ? MISSING : `${percent > 0 ? '+' : ''}${percent.toFixed(0)}%`.replace('-0%', '0%')

const problemRank = (miner, limit) => {
  const status = getDeviceStatus(miner)
  if (status === 'inactive') return 4
  if (status === 'offline') return 0
  if (temperatureTone(miner.temperature_c, limit) === 'critical') return 1
  if (status === 'stale') return 2
  return 3
}

/** Problems first, then the highest hashrate; disabled miners last. */
export const sortByProblem = (miners, limit) =>
  [...miners].sort(
    (a, b) => problemRank(a, limit) - problemRank(b, limit) || (b.hashrate_ghs || 0) - (a.hashrate_ghs || 0),
  )

const COLUMNS = {
  hashrate: { label: 'Hashrate', key: 'hashrate_ghs', render: (m) => formatHashrate(m.hashrate_ghs) },
  expected: {
    label: 'vs expected',
    render: (m) => formatDelta(vsExpected(m)),
    tone: (m) => (vsExpected(m) != null && vsExpected(m) <= -10 ? 'text-status-warning-fg' : 'text-muted-foreground'),
  },
  temperature: {
    label: 'Temp',
    key: 'temperature_c',
    render: (m) => formatTemp(m.temperature_c),
    tone: (m, limit) => temperatureClass(m.temperature_c, limit),
  },
  power: { label: 'Power', key: 'power_watts', render: (m) => formatPower(m.power_watts) },
  efficiency: {
    label: 'Efficiency',
    key: 'efficiency_j_per_th',
    render: (m) => formatEfficiency(m.efficiency_j_per_th),
  },
  trend: { label: 'Last 24 h', render: (m) => <Sparkline values={m.sparkline} className="ml-auto" /> },
}

/**
 * One row per miner: a table from 768 px, 64 px rows on a phone. Each row links to the device page.
 * The values of an offline miner are its last known ones, so they are not shown as live numbers.
 *
 * @param {object[]} miners rows of `/api/miners/summary/`, in display order
 * @param {string[]} [columns] keys of COLUMNS
 * @param {{key: string, desc: boolean}} [sort] with `onSort(key)` to make the headers sortable
 * @param {(miner: object) => React.ReactNode} [renderExtra] small marker after the name
 * @param {boolean} [offlineDetails] also show the last known hashrate of an offline miner, and its error on a phone
 */
export default function MinerTable({
  miners,
  temperatureLimit,
  columns = ['hashrate', 'expected', 'temperature', 'power', 'trend'],
  sort,
  onSort,
  renderExtra,
  offlineDetails = false,
}) {
  const rows = miners.map((miner) => {
    const status = getDeviceStatus(miner)
    const { isOffline, isDisabled, label, reason } = getDeviceAvailability(miner)
    return {
      miner,
      status,
      reason,
      live: !isOffline && !isDisabled,
      statusText: label || deviceStatusLabel(status),
      last:
        offlineDetails && isOffline && miner.hashrate_ghs != null ? `last ${formatHashrate(miner.hashrate_ghs)}` : null,
      path: deviceDetailPath(miner.make, miner.device_id),
    }
  })

  const header = (id) => {
    const { label, key } = COLUMNS[id]
    if (!onSort || !key) return label
    const active = sort?.key === key
    const Arrow = sort?.desc ? ArrowDown : ArrowUp
    return (
      <button
        type="button"
        onClick={() => onSort(key)}
        className="inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {active && <Arrow className="h-3 w-3" aria-hidden />}
        {label}
      </button>
    )
  }

  return (
    <>
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="py-2 pr-4 text-left font-medium">
              Miner
            </th>
            {columns.map((id) => (
              <th
                key={id}
                scope="col"
                aria-sort={
                  onSort && sort?.key && sort.key === COLUMNS[id].key
                    ? sort.desc
                      ? 'descending'
                      : 'ascending'
                    : undefined
                }
                className="px-3 py-2 text-right font-medium"
              >
                {header(id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ miner, status, live, statusText, last, reason, path }) => (
            <tr key={miner.id} className="relative h-11 border-b last:border-0 hover:bg-muted/50">
              <td className="py-2 pr-4">
                <span className="flex min-w-0 items-center gap-2">
                  <StatusIndicator status={DOT[status]} pulse={false} aria-label={statusText} />
                  <Link
                    to={path}
                    className="truncate rounded-sm font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {miner.name}
                  </Link>
                  <MakeBadge make={miner.make} />
                  {renderExtra?.(miner)}
                </span>
              </td>
              {live ? (
                columns.map((id) => (
                  <td
                    key={id}
                    className={cn(
                      'whitespace-nowrap px-3 text-right tabular-metrics',
                      COLUMNS[id].tone?.(miner, temperatureLimit),
                    )}
                  >
                    {COLUMNS[id].render(miner)}
                  </td>
                ))
              ) : (
                <td colSpan={columns.length} className="px-3 text-right text-muted-foreground">
                  <span className={cn(status === 'offline' && 'text-status-critical-fg')}>{statusText}</span>
                  {last && <span> · {last}</span>}
                  {reason && (
                    <span
                      className={cn('ml-2', offlineDetails && 'inline-block max-w-44 truncate align-bottom xl:max-w-64')}
                      title={reason}
                    >
                      {reason}
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y md:hidden">
        {rows.map(({ miner, status, live, statusText, last, reason, path }) => (
          <li key={miner.id} className="relative flex min-h-16 items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <StatusIndicator status={DOT[status]} pulse={false} aria-label={statusText} />
                <Link
                  to={path}
                  className="truncate rounded-sm text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {miner.name}
                </Link>
                {renderExtra?.(miner)}
              </div>
              <div className="mt-1 flex items-center gap-2 pl-4">
                <MakeBadge make={miner.make} />
                {offlineDetails && reason && (
                  <span className="truncate text-sm text-muted-foreground">{reason}</span>
                )}
              </div>
            </div>
            {live ? (
              <div className="shrink-0 text-right text-sm tabular-metrics">
                <p className="font-medium">{formatHashrate(miner.hashrate_ghs)}</p>
                <p className="text-muted-foreground">
                  <span className={temperatureClass(miner.temperature_c, temperatureLimit)}>
                    {formatTemp(miner.temperature_c)}
                  </span>
                  <span className="ml-2">{formatPower(miner.power_watts)}</span>
                </p>
              </div>
            ) : (
              <div className="shrink-0 text-right text-sm">
                <p className={status === 'offline' ? 'text-status-critical-fg' : 'text-muted-foreground'}>
                  {statusText}
                </p>
                {last && <p className="text-muted-foreground tabular-metrics">{last}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

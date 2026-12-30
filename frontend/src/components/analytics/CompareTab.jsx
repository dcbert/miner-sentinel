import Panel from '@/components/layout/Panel'
import MakeBadge from '@/components/devices/MakeBadge'
import MetricInfo from '@/components/metrics/MetricInfo'
import StatusBadge from '@/components/status/StatusBadge'
import { Button } from '@/components/ui/button'
import { Select, SelectOption } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useIsAdmin } from '@/lib/AuthContext'
import { deviceDetailPath, deviceStatusLabel, formatDuration, getDeviceAvailability, getDeviceStatus } from '@/lib/devices'
import { MISSING, formatDifficulty, formatEfficiency, formatHashrate, formatPower, formatTemp } from '@/lib/formatters'
import { temperatureClass } from '@/lib/temperature'
import { cn } from '@/lib/utils'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

const COLUMNS = [
  { key: 'name', label: 'Miner', value: (d) => (d.device_name || '').toLowerCase() },
  { key: 'make', label: 'Make', value: (d) => d.device_type || '', className: 'hidden xl:table-cell' },
  { key: 'status', label: 'Status', value: (d) => getDeviceStatus(d) },
  { key: 'hashrate', label: 'Hashrate', numeric: true, best: 'max', value: (d) => d.hashrate_ghs, format: formatHashrate },
  { key: 'power', label: 'Power', numeric: true, value: (d) => d.power_watts, format: formatPower },
  { key: 'temp', label: 'Temp', numeric: true, best: 'min', value: (d) => d.temperature_c, format: (v) => formatTemp(v) },
  { key: 'efficiency', label: 'Efficiency', numeric: true, best: 'min', value: (d) => d.efficiency_j_per_th || null, format: formatEfficiency },
  { key: 'best', label: 'Best share', numeric: true, best: 'max', value: (d) => d.best_difficulty || null, format: formatDifficulty, className: 'hidden xl:table-cell' },
  { key: 'uptime', label: 'Uptime', numeric: true, value: (d) => d.uptime_hours || null, format: (v) => (v ? formatDuration(v * 3600000) : MISSING), className: 'hidden xl:table-cell' },
]
const METRICS = COLUMNS.filter((c) => c.numeric)
const TEXT_KEYS = ['name', 'make', 'status']

const defaultDir = (key) => (TEXT_KEYS.includes(key) ? 'asc' : 'desc')

const rank = (miner) => ({ inactive: 2, offline: 1 })[getDeviceStatus(miner)] ?? 0

/** Offline and disabled miners stay last in every sort order. */
function sortMiners(miners, { key, dir }) {
  const column = COLUMNS.find((c) => c.key === key)
  const factor = dir === 'asc' ? 1 : -1
  return [...miners].sort((a, b) => {
    const group = rank(a) - rank(b)
    if (group !== 0) return group
    const av = column.value(a)
    const bv = column.value(b)
    if (av == null && bv == null) return 0
    if (av == null) return 1
    if (bv == null) return -1
    if (typeof av === 'string') return av.localeCompare(bv) * factor
    return (av - bv) * factor
  })
}

function bestValues(miners) {
  const live = miners.filter((m) => rank(m) === 0)
  return Object.fromEntries(
    COLUMNS.filter((c) => c.best).map((c) => {
      const values = live.map(c.value).filter((v) => v != null)
      const differ = values.length > 1 && new Set(values).size > 1
      return [c.key, differ ? Math[c.best](...values) : null]
    }),
  )
}

function Value({ column, miner, best, temperatureLimit }) {
  const value = column.value(miner)
  const live = rank(miner) === 0
  const isBest = live && value != null && value === best[column.key]
  const tone = live && column.key === 'temp' && temperatureClass(value, temperatureLimit)
  return (
    <span className={cn(isBest && 'font-semibold', tone)}>
      {column.format(value)}
      {isBest && <span className="sr-only"> (best)</span>}
    </span>
  )
}

function Status({ miner }) {
  const status = getDeviceStatus(miner)
  const { isOffline, label } = getDeviceAvailability(miner)
  return (
    <StatusBadge status={status === 'inactive' ? 'disabled' : status} className="whitespace-nowrap">
      {isOffline ? label : deviceStatusLabel(status)}
    </StatusBadge>
  )
}

const minerHref = (miner) =>
  miner.make && miner.device_id ? deviceDetailPath(miner.make, miner.device_id) : null

const minerKey = (miner) => `${miner.make}-${miner.device_id ?? miner.device_name}`

function MinerName({ miner, className }) {
  const href = minerHref(miner)
  const name = miner.device_name || 'Unknown'
  return href ? (
    <Link to={href} className={cn('rounded-sm font-medium hover:underline', className)} onClick={(e) => e.stopPropagation()}>
      {name}
    </Link>
  ) : (
    <span className="font-medium">{name}</span>
  )
}

function SortHead({ column, sort, onSort }) {
  const active = sort.key === column.key
  const Icon = sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('whitespace-nowrap first:pl-0 sm:first:pl-0', column.numeric && 'text-right', column.className)}
    >
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className={cn(
          'inline-flex items-center gap-1 rounded-sm hover:text-foreground',
          column.numeric && 'flex-row-reverse',
          active && 'text-foreground',
        )}
      >
        {column.label}
        {active && <Icon className="h-3 w-3" aria-hidden />}
      </button>
    </TableHead>
  )
}

function MinerRows({ rows, best, temperatureLimit }) {
  return (
    <ul className="divide-y border-y lg:hidden" aria-label="Miners">
      {rows.map((miner) => (
        <li key={minerKey(miner)} className="relative space-y-2 py-4">
          <div className="flex items-center justify-between gap-3">
            <MinerName miner={miner} className="truncate text-sm after:absolute after:inset-0" />
            <Status miner={miner} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <MakeBadge make={miner.make} />
            {rank(miner) > 0 && <span className="text-sm text-muted-foreground">Last known values</span>}
          </div>
          <dl className={cn('grid grid-cols-3 gap-x-3 gap-y-2 text-sm tabular-metrics', rank(miner) > 0 && 'text-muted-foreground')}>
            {METRICS.map((column) => (
              <div key={column.key}>
                <dt className="text-xs text-muted-foreground">{column.label}</dt>
                <dd>
                  <Value column={column} miner={miner} best={best} temperatureLimit={temperatureLimit} />
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

function PhoneSort({ sort, setSort }) {
  const ascending = sort.dir === 'asc'
  return (
    <div className="flex items-center gap-2 lg:hidden">
      <div className="flex-1">
        <Select
          value={sort.key}
          onValueChange={(key) => setSort({ key, dir: defaultDir(key) })}
          className="h-11"
          aria-label="Sort by"
        >
          {COLUMNS.map((column) => (
            <SelectOption key={column.key} value={column.key}>Sort by {column.label.toLowerCase()}</SelectOption>
          ))}
        </Select>
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-11 gap-2"
        onClick={() => setSort({ key: sort.key, dir: ascending ? 'desc' : 'asc' })}
      >
        {ascending ? <ArrowUp className="h-4 w-4" aria-hidden /> : <ArrowDown className="h-4 w-4" aria-hidden />}
        {ascending ? 'Ascending' : 'Descending'}
      </Button>
    </div>
  )
}

export default function CompareTab({ devices, temperatureLimit }) {
  const isAdmin = useIsAdmin()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const key = COLUMNS.some((c) => c.key === params.get('sort')) ? params.get('sort') : 'hashrate'
  const dir = ['asc', 'desc'].includes(params.get('dir')) ? params.get('dir') : defaultDir(key)
  const sort = { key, dir }

  const setSort = (next) =>
    setParams(
      (prev) => {
        const query = new URLSearchParams(prev)
        query.set('sort', next.key)
        query.set('dir', next.dir)
        return query
      },
      { replace: true },
    )
  const onSort = (column) =>
    setSort({ key: column, dir: column === key ? (dir === 'asc' ? 'desc' : 'asc') : defaultDir(column) })

  if (devices.length === 0) {
    return (
      <div className="space-y-3 py-8 text-center">
        <p className="text-sm text-muted-foreground">No miner readings to compare yet.</p>
        {isAdmin && (
          <Button asChild variant="outline">
            <Link to="/settings?tab=devices">Open miner settings</Link>
          </Button>
        )}
      </div>
    )
  }

  const rows = sortMiners(devices, sort)
  const best = bestValues(devices)

  return (
    <Panel className="space-y-3">
      <PhoneSort sort={sort} setSort={setSort} />
      <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLUMNS.map((column) => (
                <SortHead key={column.key} column={column} sort={sort} onSort={onSort} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((miner) => {
              const href = minerHref(miner)
              const old = rank(miner) > 0
              return (
                <TableRow
                  key={minerKey(miner)}
                  className={cn('h-11', href && 'cursor-pointer')}
                  onClick={href ? () => navigate(href) : undefined}
                >
                  <TableCell className="py-2 pl-0 text-sm sm:py-3 sm:pl-0 sm:text-sm">
                    <MinerName miner={miner} />
                    <div className="mt-1 xl:hidden"><MakeBadge make={miner.make} /></div>
                  </TableCell>
                  <TableCell className="hidden py-2 sm:py-3 xl:table-cell">
                    <MakeBadge make={miner.make} />
                  </TableCell>
                  <TableCell className="py-2 sm:py-3">
                    <Status miner={miner} />
                    {old && <span className="mt-1 block whitespace-nowrap text-sm text-muted-foreground">Last known values</span>}
                  </TableCell>
                  {METRICS.map((column) => (
                    <TableCell
                      key={column.key}
                      className={cn(
                        'whitespace-nowrap py-2 text-right text-sm tabular-metrics sm:py-3 sm:text-sm',
                        old && 'text-muted-foreground',
                        column.className,
                      )}
                    >
                      <Value column={column} miner={miner} best={best} temperatureLimit={temperatureLimit} />
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <MinerRows rows={rows} best={best} temperatureLimit={temperatureLimit} />
      <p className="text-sm text-muted-foreground">
        The best value of the online miners is bold. For efficiency and temperature, lower is better.
        <MetricInfo metric="efficiency" />
      </p>
    </Panel>
  )
}

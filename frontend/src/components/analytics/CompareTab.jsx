import CardHeading from '@/components/analytics/CardHeading'
import MetricChart from '@/components/charts/MetricChart'
import MakeBadge from '@/components/devices/MakeBadge'
import StatusBadge from '@/components/status/StatusBadge'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { deviceDetailPath, deviceStatusLabel, getDeviceAvailability, getDeviceStatus } from '@/lib/devices'
import { formatEfficiency, formatHashrate, formatNumber, formatPower, formatTemp } from '@/lib/formatters'
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, Cpu } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

const EFFICIENCY_SERIES = [
  { key: 'efficiency', name: 'Efficiency', metric: 'power', type: 'bar', format: (v) => formatEfficiency(v, 'J/TH') },
]

const COLUMNS = [
  { key: 'name', label: 'Device', value: (d) => (d.device_name || '').toLowerCase() },
  { key: 'make', label: 'Make', value: (d) => d.device_type || '', className: 'hidden sm:table-cell' },
  { key: 'status', label: 'Status', value: (d) => getDeviceStatus(d) },
  { key: 'hashrate', label: 'Hashrate', value: (d) => d.hashrate_ghs, numeric: true },
  { key: 'power', label: 'Power', value: (d) => d.power_watts, numeric: true },
  { key: 'temp', label: 'Temp', value: (d) => d.temperature_c, numeric: true, className: 'hidden sm:table-cell' },
  { key: 'efficiency', label: 'Efficiency', value: (d) => d.efficiency_j_per_th, numeric: true },
  { key: 'best', label: 'Best diff', value: (d) => d.best_difficulty, numeric: true, className: 'hidden md:table-cell' },
  { key: 'uptime', label: 'Uptime', value: (d) => d.uptime_hours, numeric: true, className: 'hidden md:table-cell' },
]

function SortHead({ column, sort, onSort }) {
  const active = sort.key === column.key
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${column.numeric ? 'text-right' : ''} ${column.className || ''}`}
    >
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className={`inline-flex items-center gap-1 hover:text-foreground ${column.numeric ? 'flex-row-reverse' : ''}`}
      >
        {column.label}
        <Icon className={`h-3 w-3 ${active ? '' : 'opacity-40'}`} aria-hidden />
      </button>
    </TableHead>
  )
}

function ComparisonTable({ devices }) {
  const navigate = useNavigate()
  const [sort, setSort] = useState({ key: 'hashrate', dir: 'desc' })

  const rows = useMemo(() => {
    const column = COLUMNS.find((c) => c.key === sort.key)
    const factor = sort.dir === 'asc' ? 1 : -1
    return [...devices].sort((a, b) => {
      const av = column.value(a)
      const bv = column.value(b)
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'string') return av.localeCompare(bv) * factor
      return (av - bv) * factor
    })
  }, [devices, sort])

  const onSort = (key) =>
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'make' || key === 'status' ? 'asc' : 'desc' }))

  return (
    <Card>
      <CardHeading icon={Cpu} title="Device comparison" description="Click a column to sort, click a row to open the device" />
      <CardContent className="px-2 sm:px-6">
        {devices.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No device data available</p>
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[560px] sm:min-w-[700px]">
              <TableHeader>
                <TableRow>
                  {COLUMNS.map((column) => (
                    <SortHead key={column.key} column={column} sort={sort} onSort={onSort} />
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((device) => {
                  const status = getDeviceStatus(device)
                  const { isOffline, isDisabled, label: offlineLabel } = getDeviceAvailability(device)
                  const muted = isOffline ? 'text-muted-foreground' : ''
                  const href = device.make && device.device_id ? deviceDetailPath(device.make, encodeURIComponent(device.device_id)) : null
                  return (
                    <TableRow
                      key={`${device.make}-${device.device_id ?? device.device_name}`}
                      className={href ? 'cursor-pointer' : ''}
                      onClick={href ? () => navigate(href) : undefined}
                    >
                      <TableCell className="font-medium">
                        {href ? (
                          <Link to={href} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                            {device.device_name || 'Unknown'}
                          </Link>
                        ) : (
                          device.device_name || 'Unknown'
                        )}
                        <span className="block sm:hidden"><MakeBadge make={device.make} /></span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <MakeBadge make={device.make} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={status === 'inactive' ? 'disabled' : status}>
                          {isOffline ? offlineLabel : isDisabled ? 'Disabled' : deviceStatusLabel(status)}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className={`text-right text-xs sm:text-sm ${muted}`}>{formatHashrate(device.hashrate_ghs)}</TableCell>
                      <TableCell className={`text-right text-xs sm:text-sm ${muted}`}>{formatPower(device.power_watts)}</TableCell>
                      <TableCell className={`hidden text-right sm:table-cell ${muted}`}>{formatTemp(device.temperature_c, 1)}</TableCell>
                      <TableCell className={`text-right text-xs sm:text-sm ${muted}`}>{formatEfficiency(device.efficiency_j_per_th, 'J/TH')}</TableCell>
                      <TableCell className={`hidden text-right font-mono text-xs md:table-cell ${muted}`}>{device.best_difficulty_formatted || '0'}</TableCell>
                      <TableCell className={`hidden text-right md:table-cell ${muted}`}>{formatNumber(device.uptime_hours, 1)}h</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function EfficiencyCard({ devices }) {
  const chartData = devices.map((d) => ({
    name: d.device_name.length > 12 ? `${d.device_name.substring(0, 12)}...` : d.device_name,
    efficiency: d.efficiency_j_per_th || 0,
  }))

  return (
    <Card>
      <CardHeading icon={BarChart3} title="Efficiency comparison" description="Power efficiency (J/TH), lower is better" />
      <CardContent className="px-2 sm:px-6">
        {devices.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No device data available</p>
        ) : (
          <div className="h-56 sm:h-64">
            <MetricChart data={chartData} series={EFFICIENCY_SERIES} xKey="name" xKind="category" />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function CompareTab({ devices }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <ComparisonTable devices={devices} />
      <EfficiencyCard devices={devices} />
    </div>
  )
}

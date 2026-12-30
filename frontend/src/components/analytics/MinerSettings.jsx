import MinerLink from '@/components/analytics/MinerLink'
import Panel from '@/components/layout/Panel'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatEfficiency, formatHashrate, formatNumber, formatTemp } from '@/lib/formatters'

const CELL = 'whitespace-nowrap px-2 py-2.5 text-right text-sm tabular-metrics last:pr-0 sm:px-2 sm:py-2.5 sm:text-sm sm:last:pr-0'
const HEAD = 'h-9 px-2 text-right last:pr-0 sm:h-9 sm:px-2 sm:text-xs sm:last:pr-0'

const hoursText = (hours) => (hours >= 48 ? `${formatNumber(hours / 24, 0)} days` : `${formatNumber(hours, 0)} h`)

function marks(setting, settings) {
  const best = (key, pick) => pick(...settings.map((s) => s[key]).filter((v) => v != null))
  return [
    setting.is_current && 'In use',
    setting.efficiency_j_per_th != null &&
      setting.efficiency_j_per_th === best('efficiency_j_per_th', Math.min) &&
      'Most efficient',
    setting.hashrate_ghs === best('hashrate_ghs', Math.max) && 'Fastest',
  ].filter(Boolean)
}

function MinerTable({ miner }) {
  return (
    <div className="py-4">
      <MinerLink miner={miner} />
      <Table aria-label={`Settings of ${miner.name}`} className="mt-1">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-9 pl-0 sm:h-9 sm:pl-0 sm:text-xs">Setting</TableHead>
            <TableHead className={HEAD}>Hashrate</TableHead>
            <TableHead className={HEAD}>Efficiency</TableHead>
            <TableHead className={`${HEAD} hidden sm:table-cell`}>Temp</TableHead>
            <TableHead className={`${HEAD} hidden sm:table-cell`}>Measured</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {miner.settings.map((s) => (
            <TableRow key={`${s.frequency_mhz}-${s.core_voltage_mv}`} className="hover:bg-transparent">
              <TableCell className="py-2.5 pl-0 text-sm sm:py-2.5 sm:pl-0 sm:text-sm">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-metrics">
                  {s.frequency_mhz} MHz{s.core_voltage_mv != null && `, ${s.core_voltage_mv} mV`}
                  {marks(s, miner.settings).map((mark) => (
                    <Badge key={mark} variant="neutral">{mark}</Badge>
                  ))}
                </span>
              </TableCell>
              <TableCell className={CELL}>{formatHashrate(s.hashrate_ghs)}</TableCell>
              <TableCell className={CELL}>{formatEfficiency(s.efficiency_j_per_th)}</TableCell>
              <TableCell className={`${CELL} hidden sm:table-cell`}>{formatTemp(s.temperature_c)}</TableCell>
              <TableCell className={`${CELL} hidden sm:table-cell`}>{hoursText(s.hours)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export default function MinerSettings({ miners }) {
  const compared = miners.filter((miner) => miner.settings.length > 1)
  return (
    <Panel aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="text-base font-semibold">Results at each setting</h2>
      <p className="text-sm text-muted-foreground">
        {compared.length
          ? 'Averages of the last 90 days while the miner was hashing, most efficient first. Settings used for less than 6 hours are left out.'
          : 'After a miner has run at two different frequencies or core voltages, for 6 hours each, you can compare them here. An Avalon sets its frequency itself, so it is not listed.'}
      </p>
      {compared.length > 0 && (
        <div className="mt-3 divide-y border-t">
          {compared.map((miner) => (
            <MinerTable key={`${miner.make}-${miner.device_id}`} miner={miner} />
          ))}
        </div>
      )}
    </Panel>
  )
}

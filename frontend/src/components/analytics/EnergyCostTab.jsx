import Panel from '@/components/layout/Panel'
import CardHeading from '@/components/analytics/CardHeading'
import EnergyUsed from '@/components/analytics/EnergyUsed'
import { formatTempTick } from '@/components/charts/chartUtils'
import MetricChart from '@/components/charts/MetricChart'
import { useIsAdmin } from '@/lib/AuthContext'
import { bucketFields } from '@/lib/chartBuckets'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MISSING, formatMoney, formatNumber, formatPower, formatTemp } from '@/lib/formatters'
import { Link } from 'react-router-dom'

const POWER_TREND_SERIES = [
  { key: 'power', name: 'Power', metric: 'power', axis: 'left', format: formatPower },
  { key: 'temp', name: 'Temperature', metric: 'temperature', axis: 'right', format: (v) => formatTemp(v, 1), tickFormat: formatTempTick },
]

const PERIODS = [
  { key: 'daily', label: 'Day' },
  { key: 'monthly', label: 'Month' },
  { key: 'yearly', label: 'Year' },
]

const toSats = (btc) => (btc == null ? null : Number(btc) * 1e8)

function verdict({ cost, currency, showRevenue }) {
  const daily = cost?.energy_costs?.daily_cost
  const profit = cost?.profitability?.daily_profit
  const revenue = cost?.mining_revenue?.daily_revenue
  const hasNetwork = cost?.network_data?.btc_price != null && cost?.network_data?.network_hashrate_ehs != null
  const missingRevenue = !showRevenue || revenue != null
    ? null
    : hasNetwork
      ? 'No miner data yet, so revenue and profit cannot be shown.'
      : 'No live network data yet, so revenue and profit cannot be shown.'

  if (daily == null) return { title: 'No power readings yet', note: missingRevenue }
  const costs = <>Mining costs {formatMoney(daily, currency)} a day in electricity</>
  if (!showRevenue) return { title: costs }
  if (revenue == null) return { title: costs, note: missingRevenue }
  if (currency !== 'USD') {
    return {
      title: costs,
      note: `Profit needs USD as the energy currency. Expected revenue is ${formatMoney(revenue, 'USD')} a day.`,
    }
  }
  if (profit == null) return { title: costs }
  if (Math.abs(profit) < 0.005) return { title: 'Mining earns about what it costs' }
  const amount = formatMoney(Math.abs(profit), currency)
  return profit > 0
    ? { title: `Mining earns ${amount} a day more than it costs`, tone: 'text-status-online-fg' }
    : { title: `Mining costs ${amount} a day more than it earns`, tone: 'text-status-critical-fg' }
}

function Answer({ cost, currency, showRevenue }) {
  const isAdmin = useIsAdmin()
  const { title, note, tone } = verdict({ cost, currency, showRevenue })
  const rate = cost?.settings?.energy_rate
  const watts = cost?.energy_consumption?.current_power_watts

  return (
    <div className="space-y-2">
      <h2 className={`text-2xl font-semibold tabular-metrics sm:text-3xl ${tone || ''}`}>{title}</h2>
      {note && <p className="text-sm">{note}</p>}
      {rate === 0 ? (
        <p className="text-sm text-muted-foreground">
          The electricity price is 0, so no costs are counted.{' '}
          {isAdmin && (
            <Link to="/settings?tab=data" className="text-foreground underline underline-offset-4">
              Set the price
            </Link>
          )}
        </p>
      ) : (
        rate != null && (
          <p className="text-sm text-muted-foreground">
            {watts != null && `At the current draw of ${formatPower(watts)} and `}
            {watts == null && 'At '}
            {formatMoney(rate, currency, { decimals: 3 })} per kWh
            {cost.settings.two_rates && ', the average of your two prices'}.
          </p>
        )
      )}
    </div>
  )
}

function PeriodTable({ cost, currency, showRevenue }) {
  const consumption = cost?.energy_consumption || {}
  const costs = cost?.energy_costs || {}
  const revenue = cost?.mining_revenue || {}
  const profit = cost?.profitability || {}
  const hasRevenue = showRevenue && revenue.daily_revenue != null
  const hasBtc = showRevenue && revenue.daily_btc != null

  const rows = [
    {
      label: 'Energy (kWh)',
      value: (p) => {
        const kwh = consumption[`${p}_kwh`]
        return formatNumber(kwh, kwh < 100 ? 1 : 0)
      },
    },
    { label: 'Cost', value: (p) => formatMoney(costs[`${p}_cost`], currency) },
    hasRevenue && { label: 'Revenue', value: (p) => formatMoney(revenue[`${p}_revenue`], 'USD') },
    hasRevenue && currency === 'USD' && {
      label: 'Result',
      strong: true,
      value: (p) => formatMoney(profit[`${p}_profit`], 'USD', { signed: true }),
      tone: (p) => {
        const value = profit[`${p}_profit`]
        if (value == null) return ''
        return value >= 0 ? 'text-status-online-fg' : 'text-status-critical-fg'
      },
    },
    hasBtc && {
      label: 'BTC mined (sats)',
      value: (p) => {
        const sats = toSats(revenue[`${p}_btc`])
        return formatNumber(sats, sats != null && sats < 10 ? 1 : 0)
      },
    },
  ].filter(Boolean)

  const breakEven = showRevenue ? profit.break_even_btc_price : null
  const satsPerKwh = showRevenue ? cost?.efficiency_metrics?.sats_per_kwh : null

  return (
    <Panel className="space-y-3">
      <Table aria-label="Energy, cost and result per period">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-0 sm:pl-0"><span className="sr-only">Value</span></TableHead>
            {PERIODS.map((p) => (
              <TableHead key={p.key} className="text-right">{p.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.label} className={`h-11 hover:bg-transparent ${row.strong ? 'font-semibold' : ''}`}>
              <th scope="row" className={`py-2 pr-2 text-left text-sm ${row.strong ? '' : 'font-normal text-muted-foreground'}`}>
                {row.label}
              </th>
              {PERIODS.map((p) => (
                <TableCell key={p.key} className={`whitespace-nowrap text-right text-sm tabular-metrics sm:text-sm ${row.tone?.(p.key) || ''}`}>
                  {row.value(p.key) ?? MISSING}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {breakEven != null && (
        <p className="text-sm text-muted-foreground">
          Break-even BTC price: <span className="text-foreground tabular-metrics">{formatMoney(breakEven, 'USD', { decimals: 0 })}</span>.
          Above this price, mining earns more than its electricity costs.
        </p>
      )}
      {satsPerKwh != null && (
        <p className="text-sm text-muted-foreground">
          Each kWh mines <span className="text-foreground tabular-metrics">{formatNumber(satsPerKwh, 0)} sats</span>.
        </p>
      )}
    </Panel>
  )
}

function PowerTrendCard({ powerTrend, rangeHours, bucketHours }) {
  const chartData = (powerTrend || []).map((item) => ({
    time: item.hour,
    power: item.power_watts ?? null,
    temp: item.temperature_c ?? null,
    ...bucketFields(item, { power: 'power_watts', temp: 'temperature_c' }),
  }))

  return (
    <Card>
      <CardHeading title="Power and temperature" />
      <CardContent>
        {chartData.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No power readings in this time range</p>
        ) : (
          <div className="h-64">
            <MetricChart data={chartData} series={POWER_TREND_SERIES} rangeHours={rangeHours} bucketHours={bucketHours} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function EnergyCostTab({ energy, cost, range, refreshKey }) {
  const showRevenue = cost?.settings?.show_revenue_stats !== false
  const currency = cost?.settings?.energy_currency || 'USD'

  return (
    <div className="space-y-6">
      <Answer cost={cost} currency={currency} showRevenue={showRevenue} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        {cost?.energy_costs?.daily_cost != null && (
          <PeriodTable cost={cost} currency={currency} showRevenue={showRevenue} />
        )}
        <EnergyUsed range={range} refreshKey={refreshKey} />
      </div>
      <PowerTrendCard powerTrend={energy.power_trend} rangeHours={range.hours} bucketHours={energy.bucket_hours} />
    </div>
  )
}

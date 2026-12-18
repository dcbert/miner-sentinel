import CardHeading from '@/components/analytics/CardHeading'
import EnergySplit from '@/components/analytics/EnergySplit'
import { formatTempTick } from '@/components/charts/chartUtils'
import MetricChart from '@/components/charts/MetricChart'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  formatBtc,
  formatEnergy,
  formatMoney,
  formatPower,
  formatSatsPerKwh,
  formatTemp,
  pickBtcUnit,
} from '@/lib/formatters'
import { Activity, DollarSign, Flame } from 'lucide-react'

const POWER_TREND_SERIES = [
  { key: 'power', name: 'Power', metric: 'power', axis: 'left', format: formatPower },
  { key: 'temp', name: 'Temperature', metric: 'temperature', axis: 'right', format: (v) => formatTemp(v, 1), tickFormat: formatTempTick },
]

function Row({ label, children, strong }) {
  return (
    <div className={`flex justify-between text-xs sm:text-sm ${strong ? 'border-t pt-2 font-medium' : ''}`}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  )
}

function CostCard({ cost }) {
  const settings = cost?.settings || {}
  const energyCosts = cost?.energy_costs || {}
  const profitability = cost?.profitability || {}
  const revenue = cost?.mining_revenue || {}
  const showRevenue = settings.show_revenue_stats !== false
  const isProfit = profitability.is_profitable
  const currency = settings.energy_currency || 'USD'
  const money = (value, options) => formatMoney(value, currency, options)

  return (
    <Card>
      <CardHeading
        icon={DollarSign}
        title="Cost analysis"
        description={showRevenue ? 'Energy costs vs mining revenue' : 'Energy costs overview'}
      />
      <CardContent className="space-y-4">
        {showRevenue ? (
          <div className={`flex items-center justify-between rounded-lg p-3 sm:p-4 ${isProfit ? 'bg-status-online/10' : 'bg-status-critical/10'}`}>
            <div>
              <p className="text-xs text-muted-foreground sm:text-sm">Daily net</p>
              <p className={`text-2xl font-bold ${isProfit ? 'text-status-online-fg' : 'text-status-critical-fg'}`}>
                {money(profitability.daily_profit, { signed: true })}
              </p>
            </div>
            <Badge variant={isProfit ? 'default' : 'destructive'} className="text-xs">
              {isProfit ? 'Profitable' : 'Loss'}
            </Badge>
          </div>
        ) : (
          <p className="rounded bg-muted/50 p-2 text-center text-xs text-muted-foreground">
            Revenue stats disabled (solo mining mode)
          </p>
        )}

        <div className="space-y-2">
          <Row label="Daily energy cost">{money(energyCosts.daily_cost == null ? null : -energyCosts.daily_cost)}</Row>
          {showRevenue && <Row label="Daily revenue">{money(revenue.daily_revenue, { signed: true })}</Row>}
          <Row label="Monthly energy cost">{money(energyCosts.monthly_cost)}</Row>
          {showRevenue && (
            <>
              <Row label="Monthly revenue">{money(revenue.monthly_revenue)}</Row>
              <Row label="Monthly profit" strong>
                <span className={(profitability.monthly_profit || 0) >= 0 ? 'text-status-online-fg' : 'text-status-critical-fg'}>
                  {money(profitability.monthly_profit, { signed: true })}
                </span>
              </Row>
            </>
          )}
          <Row label="Yearly energy cost">{money(energyCosts.yearly_cost)}</Row>
          <Row label="Energy rate">{money(settings.energy_rate, { decimals: 3 })}/kWh</Row>
        </div>

        {showRevenue && profitability.break_even_btc_price && (
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-xs text-muted-foreground">Break-even BTC price</p>
            <p className="text-lg font-semibold">{formatMoney(profitability.break_even_btc_price, 'USD', { decimals: 0 })}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ConsumptionOutputCard({ cost }) {
  const consumption = cost?.energy_consumption || {}
  const revenue = cost?.mining_revenue || {}
  const btcUnit = pickBtcUnit([revenue.daily_btc, revenue.monthly_btc, revenue.yearly_btc])

  return (
    <Card>
      <CardHeading icon={Activity} title="Consumption & output" description="Energy used and BTC mined" />
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Row label="Energy per day">{formatEnergy(consumption.daily_kwh)}</Row>
          <Row label="Energy per month">{formatEnergy(consumption.monthly_kwh)}</Row>
          <Row label="Energy per year">{formatEnergy(consumption.yearly_kwh)}</Row>
        </div>
        <div className="space-y-2 border-t pt-4">
          <Row label="BTC per day">{formatBtc(revenue.daily_btc, btcUnit)}</Row>
          <Row label="BTC per month">{formatBtc(revenue.monthly_btc, btcUnit)}</Row>
          <Row label="BTC per year">{formatBtc(revenue.yearly_btc, btcUnit)}</Row>
          <Row label="Sats per kWh">{formatSatsPerKwh(cost?.efficiency_metrics?.sats_per_kwh)}</Row>
        </div>
      </CardContent>
    </Card>
  )
}

function PowerTrendCard({ powerTrend, rangeHours }) {
  const chartData = (powerTrend || []).map((item) => ({
    time: item.hour,
    power: item.power_watts || 0,
    temp: item.temperature_c || 0,
  }))

  return (
    <Card>
      <CardHeading
        icon={Flame}
        title="Power & temperature trend"
        description="Power consumption and temperature over the selected range"
      />
      <CardContent>
        {chartData.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No power data available</p>
        ) : (
          <div className="h-64">
            <MetricChart data={chartData} series={POWER_TREND_SERIES} rangeHours={rangeHours} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function EnergyCostTab({ energy, cost, rangeHours }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CostCard cost={cost} />
        <EnergySplit energy={energy} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PowerTrendCard powerTrend={energy.power_trend} rangeHours={rangeHours} />
        <ConsumptionOutputCard cost={cost} />
      </div>
    </div>
  )
}

import { formatBtc, formatDateTime, formatHashrate, formatMoney } from '@/lib/formatters'

export default function AssumptionsLine({ assumptions }) {
  return (
    <p className="text-xs text-muted-foreground">
      Assumptions: BTC price {formatMoney(assumptions.btcPrice, 'USD', { decimals: 0 })}
      {' · '}network hashrate {formatHashrate(assumptions.networkHashrateEhs, 'EH/s')}
      {' · '}block reward {formatBtc(assumptions.blockRewardBtc)}
      {assumptions.updatedAt && ` · updated ${formatDateTime(assumptions.updatedAt)}`}
    </p>
  )
}

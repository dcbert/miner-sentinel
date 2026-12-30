import { formatWhen } from '@/components/analytics/luckText'
import { formatBtc, formatHashrate, formatMoney } from '@/lib/formatters'

export default function AssumptionsLine({ assumptions }) {
  const { btcPrice, networkHashrateEhs, blockRewardBtc, updatedAt, stale } = assumptions
  const missing = [
    btcPrice === null && 'No BTC price yet, so values in money from mining are left out.',
    networkHashrateEhs === null && 'No network hashrate yet, so block odds and mining revenue cannot be worked out.',
  ].filter(Boolean)
  const used = [
    btcPrice !== null && `BTC price ${formatMoney(btcPrice, 'USD', { decimals: 0 })}`,
    networkHashrateEhs !== null && `network hashrate ${formatHashrate(networkHashrateEhs, 'EH/s')}`,
    `block reward ${formatBtc(blockRewardBtc)} without fees`,
  ].filter(Boolean)

  return (
    <p className="border-t pt-4 text-sm text-muted-foreground">
      Based on {used.join(', ')}.{updatedAt && ` Fetched ${formatWhen(updatedAt)}.`}
      {stale && <span className="text-status-warning-fg"> Out of date: these values are more than an hour old.</span>}
      {missing.length > 0 && ` ${missing.join(' ')} They need internet access and are fetched when you open this page.`}
    </p>
  )
}

import Panel from '@/components/layout/Panel'
import StatLine from '@/components/metrics/StatLine'
import { useIsAdmin } from '@/lib/AuthContext'
import { formatHashrate, formatPercent } from '@/lib/formatters'
import { Link } from 'react-router-dom'

const BIG_GAP = -15

function verdict(difference) {
  if (Math.abs(difference) < 0.5) return 'The pool sees what your miners report.'
  const amount = formatPercent(Math.abs(difference), Math.abs(difference) < 10 ? 1 : 0)
  return `The pool sees ${amount} ${difference < 0 ? 'less' : 'more'} than your miners report.`
}

export default function PoolComparison({ pool }) {
  const isAdmin = useIsAdmin()
  return (
    <Panel aria-labelledby="pool-compare-heading" className="space-y-3">
      <h2 id="pool-compare-heading" className="text-base font-semibold">Miners and pool</h2>
      {!pool && (
        <p className="text-sm text-muted-foreground">
          No pool address is set.{' '}
          {isAdmin && (
            <Link to="/settings?tab=pool" className="text-foreground underline underline-offset-4">Set the pool</Link>
          )}
        </p>
      )}
      {pool && !pool.enough_data && (
        <p className="text-sm text-muted-foreground">
          The pool estimates your hashrate from the shares it gets, so this needs about a day of readings from the miners
          and the pool. This range has {pool.hours} hours.
        </p>
      )}
      {pool?.enough_data && (
        <>
          <StatLine
            showLabels
            items={[
              { label: 'Miners report', value: formatHashrate(pool.miners_ghs) },
              { label: 'Pool sees', value: formatHashrate(pool.pool_ghs) },
            ]}
          />
          {pool.difference_percent != null && <p className="text-sm">{verdict(pool.difference_percent)}</p>}
          <p className="text-sm text-muted-foreground">
            {pool.difference_percent != null && pool.difference_percent <= BIG_GAP
              ? 'If this stays for several days, look for rejected shares, a wrong pool address or a miner on its fallback pool.'
              : 'A difference of a few percent is normal, because the pool value moves with luck.'}
            {pool.miners_not_counted > 0 &&
              ` ${pool.miners_not_counted} ${pool.miners_not_counted === 1 ? 'miner is' : 'miners are'} not counted: no reading with this pool and address.`}
          </p>
        </>
      )}
    </Panel>
  )
}

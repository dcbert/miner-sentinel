import Panel from '@/components/layout/Panel'
import { Link } from 'react-router-dom'

import MakeBadge from '@/components/devices/MakeBadge'
import StatusBadge from '@/components/status/StatusBadge'
import { deviceDetailPath } from '@/lib/devices'
import { cn, touchTarget } from '@/lib/utils'
import { MISSING } from '@/lib/formatters'

function check(miner, poolName) {
  const { primary_pool_url: url, stratum_host: host, using_fallback: fallback } = miner
  const onFallback = fallback ? ' It now mines on its fallback pool.' : ''
  if (miner.matches_selected_pool_type === false) {
    return {
      rank: 0,
      status: 'warning',
      word: 'Different',
      reason: `Its primary pool ${host} is not ${poolName}.${onFallback}`,
    }
  }
  if (fallback) {
    return { rank: 1, status: 'warning', word: 'Fallback', reason: 'It now mines on its fallback pool.' }
  }
  if (miner.matches_selected_pool_type === true) {
    return { rank: 3, status: 'ok', word: 'Match', reason: null }
  }
  return {
    rank: 2,
    status: 'disabled',
    word: 'Unknown',
    reason: url ? `Cannot tell if ${host || url} is ${poolName}.` : 'The miner has not reported a pool address.',
  }
}

function Check({ result }) {
  return (
    <>
      <StatusBadge status={result.status}>{result.word}</StatusBadge>
      {result.reason && <p className="mt-1 text-sm text-muted-foreground">{result.reason}</p>}
    </>
  )
}

function Name({ miner }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <Link
        to={deviceDetailPath(miner.make, miner.device_id)}
        className={cn('rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring', touchTarget)}
      >
        {miner.name}
      </Link>
      <MakeBadge make={miner.make} />
    </span>
  )
}

const Url = ({ value }) =>
  value ? <span className="break-all font-mono">{value}</span> : <span>{MISSING}</span>

const inUse = (miner, url, fallback) => (miner.using_fallback === fallback && url ? ' (in use)' : '')

/** Without `poolName` there is nothing to compare with, so only the addresses are listed. */
export default function PoolMiners({ miners, poolName }) {
  const rows = miners.map((miner) => ({ miner, result: poolName ? check(miner, poolName) : null }))
  rows.sort((a, b) => (a.result?.rank ?? 0) - (b.result?.rank ?? 0) || a.miner.name.localeCompare(b.miner.name))
  const problems = rows.filter(({ result }) => result && result.rank < 2).length

  return (
    <Panel aria-labelledby="pool-miners">
      <h2 id="pool-miners" className="text-base font-semibold">
        Pool set on each miner
      </h2>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No enabled miners.</p>
      ) : (
        <>
          {problems > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {problems} of {rows.length} miners {problems === 1 ? 'needs' : 'need'} a look.
            </p>
          )}
          <table className="mt-2 hidden w-full text-sm md:table">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">Miner</th>
                {poolName && <th scope="col" className="px-3 py-2 font-medium">Check</th>}
                <th scope="col" className="px-3 py-2 font-medium">Primary pool</th>
                <th scope="col" className="py-2 pl-3 font-medium">Fallback pool</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ miner, result }) => (
                <tr key={miner.id} className="border-b align-top last:border-0">
                  <td className="py-3 pr-4">
                    <Name miner={miner} />
                  </td>
                  {result && (
                    <td className="max-w-xs px-3 py-3">
                      <Check result={result} />
                    </td>
                  )}
                  <td className="px-3 py-3">
                    <Url value={miner.primary_pool_url} />
                    <span className="text-muted-foreground">{inUse(miner, miner.primary_pool_url, false)}</span>
                  </td>
                  <td className="py-3 pl-3 text-muted-foreground">
                    <Url value={miner.fallback_pool_url} />
                    {inUse(miner, miner.fallback_pool_url, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-2 divide-y border-t md:hidden">
            {rows.map(({ miner, result }) => (
              <li key={miner.id} className="space-y-2 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <Name miner={miner} />
                  {result && <StatusBadge status={result.status}>{result.word}</StatusBadge>}
                </div>
                {result?.reason && <p>{result.reason}</p>}
                <dl className="text-muted-foreground">
                  <div>
                    <dt className="inline">Primary{inUse(miner, miner.primary_pool_url, false)}: </dt>
                    <dd className="inline">
                      <Url value={miner.primary_pool_url} />
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">Fallback{inUse(miner, miner.fallback_pool_url, true)}: </dt>
                    <dd className="inline">
                      <Url value={miner.fallback_pool_url} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

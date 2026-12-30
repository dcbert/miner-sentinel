import { useIsAdmin } from '@/lib/AuthContext'
import { Copy } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import StatLine from '@/components/metrics/StatLine'
import StatusBadge from '@/components/status/StatusBadge'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import {
  MISSING,
  formatDate,
  formatDateTime,
  formatDifficulty,
  formatHashrate,
  formatNumber,
  formatRelativeTime,
  formatTimestamp,
} from '@/lib/formatters'

const OLD_AFTER_MS = 30 * 60 * 1000

const WINDOWS = [
  { label: '1 m', key: 'hashrate_1m_ghs', text: 'hashrate_1m' },
  { label: '5 m', key: 'hashrate_5m_ghs', text: 'hashrate_5m' },
  { label: '1 h', key: 'hashrate_1h_ghs', text: 'hashrate_1hr' },
  { label: '24 h', key: 'hashrate_1d_ghs', text: 'hashrate_1d' },
  { label: '7 d', key: 'hashrate_7d_ghs', text: 'hashrate_7d' },
]

const shorten = (address) =>
  address.length > 20 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address

function Address({ address }) {
  const [full, setFull] = useState(false)

  const copy = async () => {
    try {
      // The clipboard is missing on plain http
      await navigator.clipboard.writeText(address)
      toast({ title: 'Pool address copied' })
    } catch {
      setFull(true)
      toast({ title: 'Could not copy', description: 'Select the address and copy it yourself.' })
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="min-w-0 select-all break-all font-mono text-sm text-muted-foreground" title={address}>
        {full ? address : shorten(address)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-11 w-11 shrink-0 sm:h-8 sm:w-8"
        onClick={copy}
        aria-label="Copy pool address"
      >
        <Copy className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  )
}

export default function PoolCurrent({ poolName, address, configured, latest, statistics, rangeLabel }) {
  const isAdmin = useIsAdmin()
  const sampledAt = latest?.recorded_at
  const old = sampledAt && Date.now() - new Date(sampledAt).getTime() > OLD_AFTER_MS
  const lastShare = latest?.lastshare ? latest.lastshare * 1000 : null
  // Only CKPool sends a time here; the other pools reuse the field for a miner count
  const since = latest?.pool_type === 'ckpool' && latest.authorised ? latest.authorised * 1000 : null
  const added = statistics?.total_shares
  const best = latest?.bestever ?? latest?.bestshare ?? (statistics?.best_share || null)

  return (
    <section aria-labelledby="pool-in-use" className="space-y-4">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="pool-in-use" className="text-base font-semibold">
            {poolName}
          </h2>
          {sampledAt && !old && (
            <p className="text-sm text-muted-foreground" title={formatDateTime(sampledAt)}>
              Updated {formatRelativeTime(sampledAt)}
            </p>
          )}
        </div>
        {address && <Address address={address} />}
      </div>

      {!configured && (
        <p className="text-sm">
          No pool address is set, so no new data arrives.{' '}
          {isAdmin && (
            <Link to="/settings?tab=pool" className="font-medium underline underline-offset-4">
              Open pool settings
            </Link>
          )}
        </p>
      )}

      {old && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <StatusBadge status="warning">Old data</StatusBadge>
          <p>
            The last pool sample is from {formatDateTime(sampledAt)} ({formatRelativeTime(sampledAt)}).
          </p>
        </div>
      )}

      {!latest ? (
        <p className="text-sm text-muted-foreground">No samples from this pool yet.</p>
      ) : (
        <>
          <StatLine
            showLabels
            items={[
              { label: 'Workers', value: formatNumber(latest.workers) },
              {
                label: 'Last share',
                value: lastShare ? (
                  <span title={formatDateTime(lastShare)}>{formatTimestamp(lastShare)}</span>
                ) : (
                  MISSING
                ),
                note: since ? `Connected since ${formatDate(since)}` : null,
              },
              { label: 'Pool best share', value: formatDifficulty(best) },
              {
                label: 'Total shares',
                value: formatNumber(latest.shares),
                note: added > 0 ? `+${formatNumber(added)} · ${rangeLabel}` : null,
              },
            ]}
          />
          <div className="border-t pt-3">
            <h3 className="mb-2 text-sm text-muted-foreground">Pool hashrate by time window</h3>
            <StatLine
              showLabels
              className="grid-cols-5 gap-x-2 sm:gap-x-8"
              items={WINDOWS.map(({ label, key, text }) => ({
                label,
                value: formatHashrate(latest[key] ?? latest[text]),
                tone: 'text-sm font-medium',
              }))}
            />
          </div>
        </>
      )}
    </section>
  )
}

import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { bucketPeriod } from '@/lib/chartBuckets'
import { formatDifficulty, formatHashrate, formatNumber, formatTimestamp } from '@/lib/formatters'

const PAGE_SIZE = 25

const COLUMNS = [
  { id: 'time', label: 'Time', value: (s) => new Date(s.recorded_at).getTime(), format: formatTimestamp },
  { id: '1m', label: '1 m hashrate', value: (s) => s.hashrate_1m_ghs ?? null, format: formatHashrate },
  { id: '1d', label: '24 h hashrate', value: (s) => s.hashrate_1d_ghs ?? null, format: formatHashrate },
  { id: 'workers', label: 'Workers', value: (s) => s.workers ?? null, format: formatNumber },
  { id: 'shares', label: 'Shares', value: (s) => s.shares ?? null, format: formatNumber },
  { id: 'best', label: 'Best share', value: (s) => s.bestshare ?? s.best_share ?? null, format: formatDifficulty },
]

export default function PoolSamples({ samples, bucketHours, rangeKey }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => setPage(0), [rangeKey])

  const columns = COLUMNS.filter(
    (column, i) =>
      i === 0 || samples.length < 2 || samples.some((s) => column.value(s) !== column.value(samples[0])),
  )
  const sortId = columns.some((c) => c.id === searchParams.get('sample_sort')) ? searchParams.get('sample_sort') : 'time'
  const ascending = searchParams.get('sample_dir') === 'asc'
  const sortColumn = COLUMNS.find((c) => c.id === sortId)

  const sortBy = (id) => {
    setPage(0)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('sample_sort', id)
        next.set('sample_dir', id === sortId && !ascending ? 'asc' : 'desc')
        return next
      },
      { replace: true },
    )
  }

  const sorted = [...samples].sort(
    (a, b) => ((sortColumn.value(a) ?? 0) - (sortColumn.value(b) ?? 0)) * (ascending ? 1 : -1),
  )
  const pages = Math.ceil(sorted.length / PAGE_SIZE)
  const current = Math.min(page, pages - 1)
  const start = current * PAGE_SIZE
  const period = bucketPeriod(bucketHours)
  const Arrow = ascending ? ArrowUp : ArrowDown

  return (
    <div className="space-y-3">
      <Button
        variant="outline"
        size="sm"
        className="h-11 sm:h-9"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? 'Hide samples' : 'Show samples'}
      </Button>
      {open && (
        <>
          {period && <p className="text-sm text-muted-foreground">Each row is an average per {period}.</p>}
          <Table className="tabular-metrics">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {columns.map((column, i) => (
                  <TableHead
                    key={column.id}
                    aria-sort={column.id === sortId ? (ascending ? 'ascending' : 'descending') : undefined}
                    className={`h-10 whitespace-nowrap px-2 text-xs sm:h-10 sm:px-3 sm:text-xs ${i ? 'text-right' : 'pl-0 sm:pl-0'}`}
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(column.id)}
                      className="inline-flex min-h-11 items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                    >
                      {column.id === sortId && <Arrow className="h-3 w-3" aria-hidden />}
                      {column.label}
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.slice(start, start + PAGE_SIZE).map((sample) => (
                <TableRow key={`${sample.recorded_at}-${sample.pool_address}`}>
                  {columns.map((column, i) => (
                    <TableCell
                      key={column.id}
                      className={`whitespace-nowrap px-2 py-2 text-sm sm:px-3 sm:py-2 ${i ? 'text-right' : 'pl-0 sm:pl-0'}`}
                    >
                      {column.format(column.value(sample))}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pages > 1 && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {start + 1}–{Math.min(sorted.length, start + PAGE_SIZE)} of {sorted.length}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={current === 0} onClick={() => setPage(current - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" className="h-11 sm:h-9" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

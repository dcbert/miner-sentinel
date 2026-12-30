/**
 * Activity — timeline of alerts, records and actions, by day.
 */
import ActivityTimeline, { ActivitySkeleton } from '@/components/activity/ActivityTimeline'
import EmptyState from '@/components/feedback/EmptyState'
import ErrorState from '@/components/feedback/ErrorState'
import { Button } from '@/components/ui/button'
import Segmented from '@/components/ui/segmented'
import { Select, SelectOption } from '@/components/ui/select'
import { isHighlightEvent, isProblemEvent } from '@/lib/activity'
import api from '@/lib/api'
import { currentRange } from '@/lib/currentRange'
import { unwrapList } from '@/lib/devices'
import { formatTime } from '@/lib/formatters'
import { useIsAdmin } from '@/lib/AuthContext'
import { activeChannelNames } from '@/lib/settings'
import { useTimeRange } from '@/lib/TimeRangeContext'
import useLatestRequest from '@/lib/useLatestRequest'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const FILTERS = [
  { id: 'problems', label: 'Needs attention', kind: 'problem', keep: isProblemEvent },
  { id: 'highlights', label: 'Highlights', kind: 'highlight', keep: isHighlightEvent },
  { id: 'all', label: 'All', kind: 'all', keep: () => true },
]

const PAGE_SIZE = 50
// The API returns at most this many, and every open problem must be listed
const MAX_EVENTS = 200

export default function ActivityPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const active = FILTERS.find((f) => f.id === searchParams.get('filter')) || FILTERS[0]
  const openOnly = active.id === 'problems'
  const miner = searchParams.get('miner') || ''
  const { range } = useTimeRange()
  const rangeKey = range.mode === 'custom' ? `${range.from.toISOString()}/${range.to.toISOString()}` : range.key
  const queryKey = [active.id, miner, openOnly ? '' : rangeKey].join('|')

  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [openCount, setOpenCount] = useState(0)
  const [more, setMore] = useState({ key: queryKey, limit: PAGE_SIZE })
  const [acting, setActing] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [miners, setMiners] = useState([])
  const isAdmin = useIsAdmin()
  const [channels, setChannels] = useState(null)
  const startRequest = useLatestRequest()

  let limit = more.key === queryKey ? more.limit : PAGE_SIZE
  if (openOnly) limit = MAX_EVENTS

  const fetchEvents = useCallback(async () => {
    const isCurrent = startRequest()
    const params = { open: String(openOnly), kind: active.kind, limit }
    if (miner) {
      const [make, ...id] = miner.split(':')
      params.make = make
      params.device_id = id.join(':')
    }
    if (!openOnly) {
      const live = currentRange(range)
      params.since = live.from.toISOString()
      if (range.mode === 'custom') params.until = live.to.toISOString()
    }
    try {
      const res = await api.get('/api/activity/', { params })
      if (!isCurrent()) return
      const events = res.data?.results || []
      setResult({ key: queryKey, events, at: new Date() })
      setOpenCount(res.data?.open_count ?? 0)
      setError(null)
    } catch (err) {
      console.error(err)
      if (isCurrent()) setError({ key: queryKey })
    }
  }, [active.kind, openOnly, miner, range, limit, queryKey, startRequest])

  useEffect(() => {
    fetchEvents()
  }, [fetchEvents])

  useRefreshOnVisible(fetchEvents, { intervalMs: 60000 })

  useEffect(() => {
    if (isAdmin) {
      api
        .get('/api/settings/collector/')
        .then((res) => setChannels(activeChannelNames(res.data || {})))
        .catch(() => setChannels(null))
    }
    api
      .get('/api/devices/')
      .then((res) => setMiners(unwrapList(res.data)))
      .catch(() => setMiners([]))
  }, [isAdmin])

  const setParam = (key, value) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }

  const act = async (id, action, body) => {
    setActing({ id, action })
    setActionError(null)
    try {
      await api.post(`/api/activity/${id}/${action}/`, body || {})
      await fetchEvents()
    } catch (err) {
      console.error(err)
      setActionError(
        action === 'snooze' ? 'Could not snooze this alert. Try again.' : 'Could not mark this alert as done. Try again.',
      )
    } finally {
      setActing(null)
    }
  }

  const loaded = result?.key === queryKey ? result : null
  const failed = error?.key === queryKey
  const events = loaded ? loaded.events.filter(active.keep) : []
  const full = loaded && loaded.events.length >= limit

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented
            label="Show"
            value={active.id}
            onChange={(id) => setParam('filter', id === 'problems' ? '' : id)}
            options={FILTERS.map((f) => ({
              value: f.id,
              label: f.label,
              count: f.id === 'problems' && openCount > 0 ? openCount : null,
            }))}
          />
          <div className="flex gap-2">
            <div className="min-w-0 flex-1 lg:w-56 lg:flex-none">
              <Select
                aria-label="Miner"
                className="h-11 pr-9 sm:h-9 sm:py-1"
                value={miner}
                onValueChange={(value) => setParam('miner', value)}
              >
                <SelectOption value="">All miners</SelectOption>
                {miners.map((m) => (
                  <SelectOption key={`${m.make}:${m.device_id}`} value={`${m.make}:${m.device_id}`}>
                    {m.device_name || m.device_id}
                  </SelectOption>
                ))}
              </Select>
            </div>
            <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={fetchEvents}>
              <RefreshCw aria-hidden className="mr-1.5 h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {openOnly ? 'All open problems, from any date.' : `Showing: ${range.label}.`}
          {channels?.length === 0 && (
            <span className="text-status-warning-fg"> No channel is on. Alerts are only saved in Activity.</span>
          )}
          {channels?.length > 0 && ` Alerts are sent to ${channels.join(', ')}.`}
        </p>
      </div>

      {actionError && (
        <p role="alert" className="text-sm text-status-critical-fg">
          {actionError}
        </p>
      )}
      {failed && loaded && (
        <p role="alert" className="text-sm text-status-warning-fg">
          Could not refresh. This list is from {formatTime(loaded.at)}.
        </p>
      )}

      {!loaded && failed && (
        <ErrorState
          title="Unable to load activity"
          description="Could not load the alert journal."
          onRetry={() => {
            setError(null)
            fetchEvents()
          }}
        />
      )}
      {!loaded && !failed && <ActivitySkeleton />}
      {loaded && events.length === 0 && (
        <EmptyState
          className="border-0 bg-transparent"
          title={emptyTitle(active.id)}
          description={emptyDescription(openOnly, miner, range.label)}
        />
      )}
      {events.length > 0 && (
        <ActivityTimeline
          events={events}
          bySeverity={openOnly}
          acting={acting}
          onSnooze={(id) => act(id, 'snooze', { minutes: 60 })}
          onDone={(id) => act(id, 'acknowledge')}
        />
      )}

      {full && !openOnly && limit < MAX_EVENTS && (
        <Button
          variant="outline"
          size="sm"
          className="h-11 sm:h-9"
          onClick={() => setMore({ key: queryKey, limit: limit + PAGE_SIZE })}
        >
          Load more
        </Button>
      )}
      {full && limit >= MAX_EVENTS && (
        <p className="text-sm text-muted-foreground">
          Only the newest {MAX_EVENTS} are shown.
          {!openOnly && ' Choose a custom range to see older events.'}
        </p>
      )}
    </div>
  )
}

function emptyTitle(filter) {
  if (filter === 'problems') return 'Nothing needs attention'
  return filter === 'highlights' ? 'No highlights in this range' : 'No activity in this range'
}

function emptyDescription(openOnly, miner, rangeLabel) {
  if (openOnly) {
    return miner ? 'This miner has no open problems.' : 'Records and recoveries are under Highlights.'
  }
  const who = miner ? ' for this miner' : ''
  return `Nothing${who} in this range: ${rangeLabel}. Choose a longer range at the top of the page.`
}

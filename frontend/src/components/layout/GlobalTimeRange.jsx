import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Segmented from '@/components/ui/segmented'
import { segmentBase, segmentSelected } from '@/components/ui/segmentStyles'
import { useTimeRange } from '@/lib/TimeRangeContext'
import {
  TIME_RANGE_PRESETS,
  formatRangeWindow,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from '@/lib/timeRange'
import { cn } from '@/lib/utils'
import { CalendarClock, Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

const TABS = [
  { value: 'presets', label: 'Presets' },
  { value: 'custom', label: 'Custom' },
]

/** Time range control: presets or a custom absolute window. */
export default function GlobalTimeRange({ className }) {
  const { range, setPreset, setCustomRange } = useTimeRange()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState(range.mode === 'custom' ? 'custom' : 'presets')
  const [customFrom, setCustomFrom] = useState(() => toDatetimeLocalValue(range.from))
  const [customTo, setCustomTo] = useState(() => toDatetimeLocalValue(range.to))
  const [error, setError] = useState(null)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const panelId = useId()

  // Sync custom fields when opening or when selection changes externally
  useEffect(() => {
    if (open) {
      setTab(range.mode === 'custom' ? 'custom' : 'presets')
      setCustomFrom(toDatetimeLocalValue(range.from))
      setCustomTo(toDatetimeLocalValue(range.to || new Date()))
      setError(null)
    }
  }, [open, range.mode, range.from, range.to])

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    ;(panel.querySelector('[data-preset][aria-pressed="true"]') || panel.querySelector('button')).focus()
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      triggerRef.current.focus()
    }
    const onOutside = (e) => {
      if (!rootRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  const close = () => {
    setOpen(false)
    triggerRef.current.focus()
  }

  const movePreset = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const items = [...e.currentTarget.querySelectorAll('[data-preset]')]
    const next = items.indexOf(document.activeElement) + step
    items[(next + items.length) % items.length].focus()
  }

  const handlePreset = (key) => {
    setPreset(key)
    setError(null)
    close()
  }

  const handleApplyCustom = () => {
    const from = fromDatetimeLocalValue(customFrom)
    const to = fromDatetimeLocalValue(customTo)
    if (!from || !to) {
      setError('Choose both start and end times')
      return
    }
    const result = setCustomRange(from, to)
    if (!result.ok) {
      setError(result.error || 'Invalid range')
      return
    }
    setError(null)
    close()
  }

  const setQuickCustom = (hoursBack) => {
    const to = new Date()
    const from = new Date(to.getTime() - hoursBack * 60 * 60 * 1000)
    setCustomFrom(toDatetimeLocalValue(from))
    setCustomTo(toDatetimeLocalValue(to))
    setError(null)
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Time range: ${range.label}`}
        onClick={() => setOpen((v) => !v)}
        className="max-w-full gap-2 px-3"
      >
        <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <span className="truncate tabular-nums sm:hidden">
          {range.mode === 'custom' ? range.shortLabel : range.label}
        </span>
        <span className="hidden truncate tabular-nums sm:inline">{range.label}</span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </Button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Select time range"
          className="absolute right-0 z-50 mt-1.5 max-h-[calc(100dvh-5rem)] w-[min(100vw-1.5rem,20rem)] overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="border-b p-1">
            <Segmented
              label="Kind of range"
              options={TABS}
              value={tab}
              onChange={setTab}
              className="grid grid-cols-2"
            />
          </div>

          {tab === 'presets' ? (
            <ul className="p-1" onKeyDown={movePreset}>
              {TIME_RANGE_PRESETS.map((preset) => {
                const selected = range.mode === 'preset' && range.key === preset.key
                return (
                  <li key={preset.key}>
                    <button
                      type="button"
                      data-preset
                      aria-pressed={selected}
                      onClick={() => handlePreset(preset.key)}
                      className={cn(
                        segmentBase,
                        'w-full justify-between sm:h-9',
                        selected ? segmentSelected : 'text-foreground hover:bg-accent/60',
                      )}
                    >
                      {preset.label}
                      {selected && <Check className="h-4 w-4" aria-hidden />}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="space-y-3 p-3">
              <div className="space-y-1.5">
                <Label htmlFor="tr-from">From</Label>
                <Input
                  id="tr-from"
                  type="datetime-local"
                  value={customFrom}
                  onChange={(e) => {
                    setCustomFrom(e.target.value)
                    setError(null)
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-to">To</Label>
                <Input
                  id="tr-to"
                  type="datetime-local"
                  value={customTo}
                  onChange={(e) => {
                    setCustomTo(e.target.value)
                    setError(null)
                  }}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'Last 24h', h: 24 },
                  { label: 'Last 7d', h: 24 * 7 },
                  { label: 'Last 30d', h: 24 * 30 },
                ].map((q) => (
                  <Button key={q.label} type="button" variant="outline" size="sm" onClick={() => setQuickCustom(q.h)}>
                    {q.label}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCustomTo(toDatetimeLocalValue(new Date()))}
                >
                  End = now
                </Button>
              </div>

              {error && (
                <p className="text-sm text-status-critical-fg" role="alert">{error}</p>
              )}

              <p className="text-xs text-muted-foreground">Custom ranges up to 90 days</p>

              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={close}>
                  Cancel
                </Button>
                <Button type="button" className="flex-1" onClick={handleApplyCustom}>
                  Apply range
                </Button>
              </div>
            </div>
          )}

          <p className="border-t px-3 py-2 text-xs tabular-nums text-muted-foreground">
            {formatRangeWindow(range)}
          </p>
        </div>
      )}
    </div>
  )
}

import { resolveTimeRange } from '@/lib/timeRange'

/** A preset range ends "now" at request time, not when it was selected; custom ranges stay fixed. */
export function currentRange(range) {
  return range?.mode === 'preset' ? resolveTimeRange({ mode: 'preset', key: range.key }) : range
}

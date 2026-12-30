import api from '@/lib/api'
import { currentRange } from '@/lib/currentRange'
import { toAnalyticsParams } from '@/lib/timeRange'
import useLatestRequest from '@/lib/useLatestRequest'
import { useCallback, useEffect, useState } from 'react'

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

/**
 * One analytics endpoint. Data of another range is dropped; a failed refresh keeps the last answer.
 *
 * @param {object|null} range null for endpoints that do not depend on the selected range
 * @param {*} refreshKey a new value loads again
 */
export default function useAnalyticsPart(path, range, refreshKey) {
  const rangeKey = range ? `${range.key}-${range.mode === 'preset' ? '' : `${+range.from}-${+range.to}`}` : ''
  const [state, setState] = useState({ data: null, failed: false, key: null })
  const [attempt, setAttempt] = useState(0)
  const startRequest = useLatestRequest()

  useEffect(() => {
    const isCurrent = startRequest()
    const params = range ? { ...toAnalyticsParams(currentRange(range)), tz: timeZone() } : undefined
    api
      .get(path, { params })
      .then(({ data }) => {
        if (isCurrent()) setState({ data, failed: false, key: rangeKey })
      })
      .catch(() => {
        if (!isCurrent()) return
        setState((previous) =>
          previous.key === rangeKey && previous.data ? previous : { data: null, failed: true, key: rangeKey },
        )
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, rangeKey, refreshKey, attempt, startRequest])

  const retry = useCallback(() => {
    setState({ data: null, failed: false, key: null })
    setAttempt((n) => n + 1)
  }, [])
  const matches = state.key === rangeKey
  return { data: matches ? state.data : null, failed: matches && state.failed, retry }
}

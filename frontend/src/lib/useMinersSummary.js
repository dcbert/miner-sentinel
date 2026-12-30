import api from '@/lib/api'
import useLatestRequest from '@/lib/useLatestRequest'
import { useCallback, useEffect, useState } from 'react'

/** Fleet totals and the latest reading of every miner. A failed refresh keeps the last good data. */
export function useMinersSummary() {
  const [summary, setSummary] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const startRequest = useLatestRequest()

  const reload = useCallback(async () => {
    const isCurrent = startRequest()
    try {
      const { data } = await api.get('/api/miners/summary/')
      if (!isCurrent()) return
      setSummary(data)
      setError(null)
    } catch (err) {
      if (isCurrent()) setError(err)
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }, [startRequest])

  useEffect(() => {
    reload()
  }, [reload])

  return { summary, error, loading, reload }
}

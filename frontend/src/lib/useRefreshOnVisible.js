import { useEffect, useRef } from 'react'

export const MIN_REFRESH_GAP_MS = 10000

/**
 * Polls every `intervalMs` and refreshes when the tab becomes visible again.
 * The first load stays with the caller.
 *
 * @param {() => void} refresh must not show a loading skeleton or reset user input
 * @param {{ intervalMs: number, updatedAt?: Date|null }} options
 */
export default function useRefreshOnVisible(refresh, { intervalMs, updatedAt }) {
  const refreshRef = useRef(refresh)
  const updatedAtRef = useRef(updatedAt)
  const startedAtRef = useRef(null)
  refreshRef.current = refresh
  updatedAtRef.current = updatedAt

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = Date.now()
    let timer

    const run = () => {
      const latest = Math.max(startedAtRef.current, updatedAtRef.current?.getTime() ?? 0)
      if (Date.now() - latest < MIN_REFRESH_GAP_MS) return false
      startedAtRef.current = Date.now()
      refreshRef.current()
      return true
    }
    const schedule = () => {
      clearInterval(timer)
      timer = setInterval(run, intervalMs)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && run()) schedule()
    }

    schedule()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
}

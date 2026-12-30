import { useCallback, useEffect, useRef } from 'react'

/**
 * `const isCurrent = startRequest()` before the request; after the answer, `isCurrent()` is false
 * when a newer request started or the component is gone.
 */
export default function useLatestRequest() {
  const latest = useRef(0)
  useEffect(
    () => () => {
      latest.current += 1
    },
    [],
  )
  return useCallback(() => {
    const id = ++latest.current
    return () => id === latest.current
  }, [])
}

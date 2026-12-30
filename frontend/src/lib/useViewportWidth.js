import { useEffect, useState } from 'react'

/** Columns of MinerTable that fit next to the sidebar. */
export const tableColumns = (width) => {
  if (width >= 1280) return ['hashrate', 'expected', 'temperature', 'power', 'efficiency', 'trend']
  if (width >= 1024) return ['hashrate', 'expected', 'temperature', 'power', 'trend']
  if (width >= 900) return ['hashrate', 'temperature', 'power']
  return ['hashrate', 'temperature']
}

export default function useViewportWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

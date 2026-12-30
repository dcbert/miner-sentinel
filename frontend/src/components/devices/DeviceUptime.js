import api from '@/lib/api'
import { useEffect, useState } from 'react'

/**
 * Uptime per window ('24h', '7d', '30d'), null while unknown.
 *
 * @param {unknown} [refreshKey] a change reloads the numbers
 */
export default function useDeviceUptime(make, deviceId, refreshKey) {
  const [windows, setWindows] = useState(null)

  useEffect(() => {
    let current = true
    api
      .get('/api/uptime/', { params: { make, device_id: deviceId } })
      .then((res) => current && setWindows(res.data?.devices?.[0]?.windows || null))
      .catch(() => current && setWindows(null))
    return () => {
      current = false
    }
  }, [make, deviceId, refreshKey])

  return windows
}

import api from '@/lib/api'
import { getDeviceAvailability, unwrapList } from '@/lib/devices'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'
import { useCallback, useEffect, useState } from 'react'

export const APP_NAME = 'MinerSentinel'

export function buildTitle({ page, offlineCount = 0, alertCount = 0 }) {
  let state = null
  if (offlineCount > 0) state = `${offlineCount} offline`
  else if (alertCount > 0) state = `${alertCount} alert${alertCount === 1 ? '' : 's'}`
  return [state, page, APP_NAME].filter(Boolean).join(' · ')
}

// The address bar can hold a lone "%", which decodeURIComponent rejects
function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Title of a signed-in page: fleet problem (if any), page or device name, app name. */
export default function useDocumentTitle(pathname, pageTitle) {
  const [devices, setDevices] = useState([])
  const [alertCount, setAlertCount] = useState(0)

  const load = useCallback(async () => {
    const [devicesRes, activityRes] = await Promise.all([
      api.get('/api/devices/').catch(() => null),
      api.get('/api/activity/', { params: { open: 'true', kind: 'problem', limit: 1 } }).catch(() => null),
    ])
    if (devicesRes?.data) setDevices(unwrapList(devicesRes.data))
    if (activityRes?.data) setAlertCount(activityRes.data.open_count ?? 0)
  }, [])

  useEffect(() => {
    load()
  }, [load, pathname])

  useRefreshOnVisible(load, { intervalMs: 60000 })

  const [section, make, deviceId] = pathname.split('/').filter(Boolean)
  const device =
    section === 'devices'
      ? devices.find((d) => d.make === make && d.device_id === safeDecode(deviceId || ''))
      : null
  const offlineCount = devices.filter((d) => getDeviceAvailability(d).isOffline).length
  const title = buildTitle({ page: device?.device_name || pageTitle, offlineCount, alertCount })

  useEffect(() => {
    document.title = title
  }, [title])

  useEffect(() => () => {
    document.title = APP_NAME
  }, [])
}

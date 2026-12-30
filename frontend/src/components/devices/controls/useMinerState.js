import { useCallback, useEffect, useState } from 'react'

import api from '@/lib/api'
import { fetchCollectorStatus } from '@/lib/collectorStatus'
import { deviceApiPath } from '@/lib/devices'
import useLatestRequest from '@/lib/useLatestRequest'
import useRefreshOnVisible from '@/lib/useRefreshOnVisible'

const REFRESH_MS = 30000
// Hashrate can stay above 0 for a while after a pause, because miners report an average
const PAUSE_SETTLE_MS = 5 * 60 * 1000

function readWorkmode(system) {
  const raw = system?.details?.WORKMODE ?? system?.details?.workmode ?? system?.workmode
  const n = parseInt(String(raw ?? '').replace(/[^\d-]/g, ''), 10)
  return [0, 1, 2].includes(n) ? n : null
}

const reported = (v) => (v == null || v === '' ? null : Math.round(Number(v)))
const positive = (v) => (v != null && v !== '' && Number(v) > 0 ? Math.round(Number(v)) : null)

function poolAddress(url, port) {
  if (!url) return null
  return port && !/:\d+\/?$/.test(url) ? `${url}:${port}` : url
}

/** What the miner reported last. Null means it was not reported. */
export function readSettings(make, data) {
  const system = data?.latest_system || {}
  const hardware = data?.latest_hardware || {}
  const mining = data?.latest_mining || {}
  // Only AxeOS reports the fan mode; the API fills in "automatic" for the other makes
  const knowsFanMode = make === 'bitaxe' && !!data?.latest_system
  const hashrate = mining.hashrate_ghs
  return {
    fan: {
      mode: knowsFanMode ? (system.auto_fan_speed === false ? 'fixed' : 'auto') : null,
      percent: reported(system.fan_speed_percent),
      rpm: hardware.fan_speed_rpm ?? null,
    },
    frequency: positive(hardware.frequency_mhz),
    // hardware.voltage is the input voltage, never a substitute for the core voltage
    voltage: positive(system.core_voltage),
    workmode: readWorkmode(data?.latest_system),
    mining: hashrate == null ? null : hashrate > 0 ? 'running' : 'idle',
    pool: poolAddress(system.stratum_url || mining.pool_url, system.stratum_port),
  }
}

/** Current values and collector reachability, plus what the user just set and no reading shows yet. */
export default function useMinerState(make, deviceId, device) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [collectorDown, setCollectorDown] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [applied, setApplied] = useState({})
  const startRequest = useLatestRequest()

  const reload = useCallback(async () => {
    const isCurrent = startRequest()
    const [details, collector] = await Promise.allSettled([
      api.get(`${deviceApiPath(make, deviceId)}/details/`, { params: { hours: 1 } }),
      fetchCollectorStatus(),
    ])
    if (!isCurrent()) return
    if (details.status === 'fulfilled') {
      setData(details.value.data)
      const reading = details.value.data?.latest_mining
      setApplied((prev) => {
        const pause = prev.mining
        const stopped =
          pause?.value === 'paused' && reading?.hashrate_ghs === 0 && reading.recorded_at !== pause.readingAt
        if (!stopped) return prev
        const next = { ...prev }
        delete next.mining
        return next
      })
    }
    setFailed(details.status === 'rejected')
    setCollectorDown(collector.value?.reachable === false)
    setLoaded(true)
  }, [make, deviceId, startRequest])

  useEffect(() => {
    reload()
  }, [reload])
  useRefreshOnVisible(reload, { intervalMs: REFRESH_MS })

  const readingAt = data?.latest_mining?.recorded_at ?? null
  // The page's copy of the readings covers for a failed request of our own
  const settings = readSettings(make, data ?? device)
  let pauseIgnored = false
  for (const [key, entry] of Object.entries(applied)) {
    const newerReading = readingAt !== entry.readingAt && settings[key] != null
    const paused = entry.value === 'paused'
    if (paused && newerReading && Date.now() - entry.at > PAUSE_SETTLE_MS) pauseIgnored = true
    else if (paused || !newerReading) settings[key] = entry.value
  }

  const remember = useCallback(
    (key, value) => setApplied((prev) => ({ ...prev, [key]: { value, readingAt, at: Date.now() } })),
    [readingAt],
  )
  const forget = useCallback(() => {
    setApplied({})
    reload()
  }, [reload])

  return { settings, pauseIgnored, loaded, failed, collectorDown, reload, remember, forget }
}

import { sortByProblem } from '@/components/miners/MinerTable'
import { getDeviceAvailability } from '@/lib/devices'

export const SORT_KEYS = ['hashrate_ghs', 'temperature_c', 'power_watts', 'efficiency_j_per_th']

export function filterMiners(miners, { search, status, make }) {
  const q = search.trim().toLowerCase()
  return miners.filter((miner) => {
    const { isOffline, isDisabled } = getDeviceAvailability(miner)
    if (status === 'online' && (isOffline || isDisabled)) return false
    if (status === 'offline' && !isOffline) return false
    if (make !== 'all' && miner.make !== make) return false
    return !q || `${miner.name || ''} ${miner.device_id || ''} ${miner.ip_address || ''}`.toLowerCase().includes(q)
  })
}

// Offline and disabled miners show no value, so they stay at the end in both directions
export function sortMiners(miners, sort, temperatureLimit) {
  if (!sort) return sortByProblem(miners, temperatureLimit)
  const value = (miner) => {
    const { isOffline, isDisabled } = getDeviceAvailability(miner)
    return isOffline || isDisabled ? null : miner[sort.key]
  }
  return [...miners].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    if (va == null || vb == null) return (va == null) - (vb == null)
    return sort.desc ? vb - va : va - vb
  })
}

import { formatDifficulty, MISSING } from '@/lib/formatters'

// Keep the wording in step with docs/guide/metrics.md
export const METRICS = {
  hashrate: {
    title: 'Hashrate',
    description:
      'Fleet hashrate is what the miners report. Pool hashrate is what the pool estimates from the shares it receives, so the two differ.',
    formula: 'sum of the latest hashrate reading of each miner that is not offline or disabled',
  },
  onlineHashrate: {
    title: 'Hashrate of online miners',
    description: 'What the miners report. Offline and disabled miners are left out, so they do not improve your odds.',
    formula: 'sum of the latest hashrate reading of each enabled miner that is online',
  },
  bestShare: {
    title: 'Best share',
    description:
      'The hardest share found, as a difficulty. Miners and pool keep their own records, so the two can differ.',
    formula:
      'miners: highest best difficulty in the stored history · pool: the best-ever value in the latest pool sample',
  },
  efficiency: {
    title: 'Efficiency',
    description: 'Energy used for each terahash, in J/TH. Lower is better.',
    formula: 'power (W) / hashrate (TH/s), from the latest readings of miners that report both',
  },
}

export const bestShareDisplay = (summary) => {
  const device = summary?.device?.difficulty
  const pool = summary?.pool?.difficulty
  if (device) {
    return {
      value: formatDifficulty(device),
      source: pool ? `Miners · pool: ${formatDifficulty(pool)}` : 'Miners',
    }
  }
  if (pool) return { value: formatDifficulty(pool), source: 'Pool reported' }
  return { value: MISSING, source: 'No shares yet' }
}

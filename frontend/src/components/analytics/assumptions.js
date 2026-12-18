export const BLOCKS_PER_DAY = 144

// Used when the API has no cached network data yet.
const FALLBACK = { btcPrice: 100000, networkHashrateEhs: 750, blockRewardBtc: 3.125 }

/** One set of network assumptions shared by every Analytics tab. */
export function resolveAssumptions(cost) {
  const num = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback)
  return {
    btcPrice: num(cost?.mining_revenue?.btc_price, FALLBACK.btcPrice),
    networkHashrateEhs: num(cost?.assumptions?.network_hashrate_ehs, FALLBACK.networkHashrateEhs),
    blockRewardBtc: num(cost?.assumptions?.btc_per_block, FALLBACK.blockRewardBtc),
    updatedAt: cost?.network_data?.updated_at || null,
  }
}

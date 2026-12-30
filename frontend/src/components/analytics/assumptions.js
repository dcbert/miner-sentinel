export const BLOCKS_PER_DAY = 144
export const BLOCK_SUBSIDY_BTC = 3.125

const positive = (value) => (Number(value) > 0 ? Number(value) : null)

/** One set of network values shared by every Analytics tab; null means never fetched. */
export function resolveAssumptions(cost) {
  const live = cost?.network_data || {}
  return {
    btcPrice: positive(live.btc_price),
    networkHashrateEhs: positive(live.network_hashrate_ehs),
    blockRewardBtc: BLOCK_SUBSIDY_BTC,
    updatedAt: live.updated_at || null,
    stale: Boolean(live.stale),
  }
}

export function needsNetworkRefresh(network) {
  if (!network?.btc_price || !network.network_hashrate_ehs || network.stale) return true
  return !(Date.now() - new Date(network.updated_at).getTime() <= 10 * 60 * 1000)
}

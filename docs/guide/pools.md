# Pools

MinerSentinel reads statistics from **one solo pool** at a time, the one selected in **Settings → Data Collector → Mining Pool**. It is fetched in every collection cycle, on the same interval as your miners. If no address is set for the selected pool, the pool is skipped.

| Pool | What you enter | Default API address | Windows shown |
|---|---|---|---|
| CKPool | your Bitcoin address (or pool username), and the server: solo, eusolo, ussolo `.ckpool.org` or your own | `https://eusolo.ckpool.org` | 1m, 5m, 1h, 1d, 7d |
| Public Pool | your Bitcoin address and the URL of your Public Pool instance, e.g. `http://192.168.1.100:3334` | `http://localhost:3334` | current hashrate only |
| BTC PoW Lab | your verified Bitcoin address | `https://btcpowlab-pool.com/public/v1` | 5m, 1h, 24h |
| Parasite | your Bitcoin address; your stats must be public on parasite.space | `https://parasite.space/api` | 1m, 5m, 1h, 1d, 7d |

After saving, click **Trigger Manual Poll** once to see data right away.

## Per pool

- **CKPool** reads `/users/<address>`: hashrate windows, workers, shares, best share, best ever, last share. Any other pool that runs ckpool and serves `/users/<address>` works the same way: choose the custom server and enter its URL.
- **Public Pool** reads `/api/client/<address>` and `/api/pool`: the sum of your workers' hashrate, workers, best difficulty, and the pool's total hashrate and miners. Shares and last-share time are not available.
- **BTC PoW Lab** reads `/miner/<address>` and `/pool`: hashrate windows, workers online, accepted shares, best share, last share. A reply older than 5 minutes is treated as stale and ignored.
- **Parasite** reads `/user/<address>`, `/pool-stats` and your history: hashrate windows computed from history, workers, best difficulty, last submission, pool hashrate and users. Shares are not available. Your miners point their stratum to `parasite.wtf:42069`. "User not found" usually means your stats are set to private.

## Stratum compare

**Mining → Pool** shows each miner's primary and fallback stratum URL next to the selected pool, so you can spot a miner that points somewhere else. It compares host names, not ports; it does not poll other pools.

- **Match**: the miner's host is the host of the pool URL in Settings, a subdomain of it, or a known host of the selected pool type.
- **Different**: the miner points to another known pool, or the selected pool is a well-known one and the miner's host is not part of it.
- **Unknown**: it cannot be told. The miner reported no stratum URL, or the pool URL in Settings is not a well-known pool (for example `localhost` or your own server) and the miner's host is not the same host or a subdomain of it. Check the stratum URL yourself.

## When the pool cannot be reached

A failed fetch raises the **Pool stats unavailable** alert (`pool_down`) right away, and also **Collector unhealthy** (`collector_down`) for that cycle. See [Alerts](./alerts).

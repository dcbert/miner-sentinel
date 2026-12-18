# Dashboards

Use the **Range** control at the top (1h, 6h, 24h, 7d, 30d, 90d or custom; default 30d). Charts and Analytics follow it.

## Overview

![Overview dashboard](../images/overview-dashboard.png)

- Fleet numbers: hashrate, share acceptance, best share, power.
- Charts with optional markers where incidents happened.
- **Issues needing attention** (amber or red): open problems only.
- **Recent highlights** (green): new best shares, recoveries, successful controls.
- A chip **N firmware updates** when N miners run an older firmware than the latest release. It links to Mining. It is hidden when N is 0. See [Firmware updates](#firmware-updates).

## Mining

![Mining dashboard](../images/mining-dashboard.png)

- **Advisor**: suggested next actions, see [Activity and Advisor](./activity#advisor).
- Device cards or table, with filters (online or offline, make). A small **Update** marker shows a miner with a newer firmware release.
- **Pool** tab: pool history, and your miners' stratum settings compared with the selected pool. See [Pools](./pools).

## Analytics

![Analytics dashboard](../images/analytics-dashboard.png)

Tabs: **Luck** (best share history, block odds, solo outlook), **Energy & cost** and **Compare devices**. The tab is kept in the URL (`?tab=luck`, `energy` or `compare`). Odds read as "1 in 7,002,398 per block". The assumptions line (BTC price, network hashrate, block reward) is shown once above the tabs. In Compare devices, click a column header to sort and click a row to open the device. Set your electricity price and currency in **Settings → Data & costs** so Energy & cost is right.

## Device page

Open a device from Mining. The page has Performance, Hardware, Network, System and **Controls** tabs.

![Device details](../images/device-details.png)

## Firmware updates

The device page shows the installed firmware and whether a newer release exists, for example "Firmware v2.15.4 · Up to date" or "Firmware v2.15.4 · v2.15.5 available". For an update it also shows the release date and a **Release notes** link to GitHub. MinerSentinel never flashes a miner. You update it yourself.

| Miner | Release feed |
|---|---|
| Bitaxe (AxeOS) | `bitaxeorg/ESP-Miner` |
| NerdQAxe and NerdAxe boards (the AxeOS device model or hostname starts with "Nerd") | `shufps/ESP-Miner-NerdQAxePlus` |
| Avalon | No public feed. The installed version (`LVERSION`) is shown with "No update feed". |
| NMAxe, NerdNOS | No feed. The installed version is shown. |

The data service asks GitHub (unauthenticated, 10 second timeout) at most once every 12 hours and keeps the answer. If GitHub cannot be reached, the page shows "Could not check" with the time of the last check, and the last known release is still used. To stop these requests, turn off **Check for firmware updates** in **Settings → Data & costs**. The firmware line then reads "Update check is off".

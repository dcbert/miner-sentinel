# Dashboards

Use the **Range** control at the top (1h, 6h, 24h, 7d, 30d, 90d or custom; default 30d). Charts and Analytics follow it.

## Overview

![Overview dashboard](../images/overview-dashboard.png)

- Fleet numbers: hashrate, share acceptance, best share, power.
- Charts with optional markers where incidents happened.
- **Issues needing attention** (amber or red): open problems only.
- **Recent highlights** (green): new best shares, recoveries, successful controls.

## Mining

![Mining dashboard](../images/mining-dashboard.png)

- **Advisor**: suggested next actions, see [Activity and Advisor](./activity#advisor).
- Device cards or table, with filters (online or offline, make).
- **Pool** tab: pool history, and your miners' stratum settings compared with the selected pool. See [Pools](./pools).

## Analytics

![Analytics dashboard](../images/analytics-dashboard.png)

Tabs: **Luck** (best share history, block odds, solo outlook), **Energy & cost** and **Compare devices**. The tab is kept in the URL (`?tab=luck`, `energy` or `compare`). Odds read as "1 in 7,002,398 per block". The assumptions line (BTC price, network hashrate, block reward) is shown once above the tabs. In Compare devices, click a column header to sort and click a row to open the device. Set your electricity price and currency in **Settings → Data & costs** so Energy & cost is right.

## Device page

Open a device from Mining. The page has Performance, Hardware, Network, System and **Controls** tabs.

![Device details](../images/device-details.png)

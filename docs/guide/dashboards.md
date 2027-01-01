# Dashboards

Use the time range button at the top right (1h, 6h, 24h, 7d, 30d, 90d or custom; default 24h). Charts and Analytics follow it. [Metrics](./metrics) says where each number comes from.

## Fresh data and tab titles

Overview, Mining, the device page, Analytics and Activity reload their data on a timer, and again when you come back to the browser tab (unless the data is less than 10 seconds old). A range such as 24h always ends at the time of the reload. When a reload fails, Mining keeps what it showed before, with the time of that reading. While the data collector cannot be reached, Overview shows a warning and does not say that nothing needs attention.

The tab title names the page, or the miner on a device page. When something is wrong it starts with the number of offline miners, or else the number of open alerts, for example "1 offline · Overview · MinerSentinel". Disabled miners are not counted as offline.

A value with no data shows as "—" or "No data yet", without a colour or a verdict. A measured zero shows as 0.

## Long ranges

On long ranges a chart shows one point per time bucket, not every sample. The chart says so under the plot.

| Range | Device and pool charts | Fleet charts (Overview, Energy & cost) |
|---|---|---|
| up to 48 hours | every sample | average per hour |
| more than 48 hours, up to 14 days (7d) | average per hour | average per hour |
| more than 14 days, up to 45 days (30d) | average per 4 hours | average per 4 hours |
| more than 45 days (90d) | average per day | average per day |

- For ranges over 48 hours, the line is the average. The band around hashrate, temperature and power shows the lowest and highest value in the bucket.
- The line breaks where there is no data.
- Buckets start on UTC boundaries, so a day is a UTC day.
- Fleet values are computed per time step first: each miner is averaged in the step, then hashrate and power are added and temperature is averaged over the miners. The average, lowest and highest value of the bucket come from these fleet values. A step is at least 10 minutes and at least twice the polling interval (at most 60 minutes).
- The pool band is for the 1 minute hashrate.

## Overview

![Overview dashboard](../images/overview-dashboard.png)

From top to bottom:

- A banner when a block was found, and a warning when the data collector does not answer or sends no new readings.
- Five cards: how many enabled miners are online with the time of the newest reading, and the fleet's hashrate (with the percent of expected), power (with the cost per day), efficiency and best share.
- The hashrate chart, with markers where incidents happened, and next to it **Needs attention**: one line for each open problem, at most five, then a link to Activity. An offline miner, or a miner at or above your temperature limit, is listed even when its alert is off. With no problem the page says **Nothing needs attention**.
- The miners, with problems first. With more than 12 miners the page shows 10 and a link to Mining.
- The temperature and power chart, and next to it the numbers of the selected range: average and highest hashrate and temperature, hashrate stability, shares, best share and pool hashrate. Stability says how steady the fleet hashrate was, not how healthy it is now.
- **Highlights**: the latest records and recoveries, and a line when miners have a newer firmware release (see [Firmware updates](#firmware-updates)).

Pool hashrate windows are on **Mining → Pool**.

## Mining

![Mining dashboard](../images/mining-dashboard.png)

- One line of fleet numbers: miners online, hashrate and power, with the age of the newest reading and a **Refresh** button. A red banner shows when the data collector does not answer or the readings are old.
- **Fleet** tab: search, status (all, online, offline), make, and table or cards. The table is the default for more than 6 miners; a phone always shows short rows. Problems come first. Click **Hashrate**, **Temp**, **Power** or **Efficiency** to sort; a third click restores the default order. A small **Update** marker shows a miner with a newer firmware release.
- **Suggestions** below the list open the Advisor, see [Activity and Advisor](./activity#advisor).
- The tab, search, filters, view and sort are kept in the address bar, for example `/mining?status=offline`.
- **Pool** tab: pool history, and your miners' stratum settings compared with the selected pool. See [Pools](./pools).

## Pool

The **Pool** tab of the Mining page shows, from top to bottom:

- The pool in use: its name, your address (shortened, with a copy button), the number of workers, the last share, the pool best share and the total shares. Below, the pool hashrate over 1 minute, 5 minutes, 1 hour, 24 hours and 7 days.
- A chart of the pool hashrate for the selected time range, with the highest 1 minute value.
- **Pool set on each miner**: the primary and fallback pool of each enabled miner. Miners with a problem come first, with the reason: **Different** (the primary pool is not the pool in Settings), **Fallback** (the miner now mines on its fallback pool) or **Unknown** (the app cannot tell).
- **Show samples**: the pool history as a table. A column with the same value in all rows is hidden. Click a column header to sort.

**Old data** appears when the last pool sample is more than 30 minutes old. If no pool address is set, the tab links to **Settings → Pool**.

## Analytics

![Analytics dashboard](../images/analytics-dashboard.png)

Tabs: **Performance**, **Luck**, **Energy & cost** and **Compare**. The tab is kept in the URL (`?tab=performance`, `luck`, `energy` or `compare`). Next to the tabs you see the time of the newest miner reading. When the data collector does not answer, or no new reading arrived for three polling intervals, a red banner says so.

**Performance** shows which miner loses hashrate, since when, and what a change did:

- How many miners ran below their normal hashrate, and one row for each miner, the largest loss first. Each bar is one hour (ranges up to 2 days), one day (up to 31 days) or one week. A full bar is the normal hashrate. Select the bars of a miner to see what it lost and when. See [Lost hashrate](./metrics#lost-hashrate).
- **Before and after a change**: hashrate, power, efficiency, temperature and rejected shares before and after a change of frequency, core voltage, fan, work mode, tuning profile or firmware. It lists the newest 20 changes of the last 90 days, whatever range is selected.
- **Miners and pool**: the hashrate your miners report next to the hashrate the pool sees.
- **Results at each setting**: the averages at each frequency and core voltage a miner has used, the most efficient first.

**Luck**, from top to bottom:

- One sentence with your chance to find a block this year, for example "About 1 in 166 to find a block this year". A very large fleet reads as the number of blocks to expect. It uses the hashrate of the miners that are online now.
- The odds per block, per day, per month and per year.
- Your best share: its difficulty, when it was found, by which miner, the expected time to a new best, and the chance to beat it within 1 hour, 24 hours and 7 days.
- The next best shares. Five are shown, **Show all** lists the rest.
- A chart of the best share over time, only when a new best share was found in the chosen range. Otherwise one line says that there is none.

**Energy & cost** starts with the answer: what mining earns or costs a day. One table then shows energy, cost, revenue, result and mined sats for a day, a month (30 days) and a year (365 days), based on the power your miners draw now. There is no result when the energy currency is not USD, because revenue is in USD. With **Show revenue** off, the tab shows energy and cost only. Set your electricity price and currency in **Settings → Data & costs**.

**Energy used** next to it is measured: the kWh and the cost of the selected range, for each miner, compared with the period of the same length before it. With a **Second price** in the settings it also shows what was used in those hours. See [Energy](./metrics#energy).

**Compare** is one table. Click a column header (on a phone, use **Sort by**) to sort, and click a miner to open it. The sort is kept in the URL. Offline and disabled miners are always last and show their last known values. The best value of the online miners is bold; for efficiency and temperature, lower is better.

The line at the end of the page lists the BTC price, the network hashrate, the block reward and the time the values were fetched. The price (CoinGecko) and the hashrate (mempool.space) need internet access. Analytics fetches them again only when there is no saved value or the saved one is more than 10 minutes old. Values older than one hour are marked **Out of date**. Until a first fetch works, the page says what is missing and shows no odds or revenue. The block reward is the fixed subsidy of 3.125 BTC, without transaction fees.

## Device page

Open a miner from Mining. The header shows **Mining / name**, the status, the make, the address, the firmware version (with **Update** when a newer release exists) and the time of the last reading. Under it are four numbers: hashrate with the percent of expected, temperature with fan speed, power with efficiency, and [uptime](#uptime). The temperature is yellow from 10 °C below your alert limit and red from the limit.

The **⋯** menu has **Copy diagnostics**, **Refresh**, **Open miner web page** (miners read over HTTP), **Release notes** (when there is an update) and the troubleshooting guide.

The page has three tabs. The tab is kept in the URL (`?tab=performance`, `details` or `controls`); old links with `hardware`, `network` or `system` open Details.

- **Performance**: hashrate, temperature and power charts, and shares (best share, accepted shares, acceptance rate, blocks found).
- **Details**: what the miner reports, in four groups: Chip, Cooling, Network and pool, Firmware and system. Rows without data are not shown.
- **Controls**: see [Controls](./controls).

When a miner is offline the page says why and when it was last seen, shows **Check again**, and shows the last known values in grey.

![Device details](../images/device-details.png)

### Uptime

The miner page shows uptime for the last 24 hours, 7 days and 30 days, from MinerSentinel's own polls. It is not the miner's "uptime since boot".

**Uptime = time slots with an answer / expected time slots.**

- A slot is 10 minutes, or two polling intervals when that is longer. A slot counts as answered when at least one poll in it got data.
- The count starts at the first stored reading of the miner, or when the miner was added if that is later. The slot that is still running is not counted.
- A failed poll stores nothing. To tell "the miner was down" from "MinerSentinel was not running", a slot with no data at all is **left out** when another source could have shown that the collector was running: another enabled miner, or a pool with data in the last 24 hours. It applies from the first data of that source.

`—` means unknown: the miner never answered, it is disabled, or no complete slot exists yet.

Limits:

- With one miner and no pool, time when MinerSentinel was off counts as downtime.
- If every watched source was silent (for example all miners off and no pool data), that time is left out, not counted as downtime.
- Time when a miner was disabled is not recorded. After you enable it again, that time counts as downtime.
- Outages shorter than a slot can be missed.
- The current polling interval is used for the whole period. If you polled much less often before (an interval longer than the slot size today), older uptime looks lower.
- History is limited by the metrics retention setting. With a retention of 7 days, the 30 day figure covers 7 days.

## Firmware updates

The miner page shows the installed firmware in the header, with **Update** when a newer release exists. **Details → Firmware and system → Update check** shows the result, for example "Up to date" or "v2.15.5 available". For an update it also shows the release date and a **Release notes** link to GitHub. MinerSentinel never flashes a miner. You update it yourself.

| Miner | Release feed |
|---|---|
| Bitaxe (AxeOS) | `bitaxeorg/ESP-Miner` |
| NerdQAxe and NerdAxe boards (the AxeOS device model or hostname starts with "Nerd") | `shufps/ESP-Miner-NerdQAxePlus` |
| Avalon | No public feed. The installed version (`LVERSION`) is shown with "No update feed". |
| NMAxe, NerdNOS | No feed. The installed version is shown. |

The data service asks GitHub (unauthenticated, 10 second timeout) at most once every 12 hours and keeps the answer. If GitHub cannot be reached, Details shows "Could not check" with the time of the last check, and the last known release is still used. To stop these requests, turn off **Check for firmware updates** in **Settings → Data & costs**. **Update check** then reads "Update check is off".

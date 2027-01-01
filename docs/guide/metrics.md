# Metrics

Each metric has one definition and one unit on every page. Where the miners and the pool both report a value, the page says which one you see. The info button next to a metric shows its formula, also on a touch screen.

"Latest reading" means the last sample stored for a miner. A miner that is offline keeps its last reading.

## Current fleet values

Current hashrate, power, average temperature, average fan speed, efficiency and energy cost count only the miners that are **not offline and not disabled**. A miner is offline when its last poll failed, when it was never reached, or when it has not answered for more than 60 minutes. A stale miner (10 to 60 minutes) still counts. When no miner counts, the value is "—", not 0.

The list of miners still shows the last known values of an offline miner. Share counts since the last reboot and the acceptance rate include all enabled miners: they are totals, not current values.

## Hashrate

Unit: H/s, with the prefix chosen by size.

| Name | Source | Definition |
|---|---|---|
| Fleet (or Total) hashrate | miners | sum of the latest reading of each miner that [counts](#current-fleet-values) |
| Expected fleet hashrate | miners | sum of the expected hashrate of the same miners; "—" when one of them does not report it |
| Pool hashrate (1m to 7d) | pool | the pool's estimate over that window, from the shares it receives |
| Peak hashrate (hourly) | miners | highest hour in the selected range; each hour is the sum of every miner's average |
| Max pool hashrate (1m) | pool | highest 1-minute pool value in the selected range |
| Hashrate stability | miners | how little the hourly fleet hashrate varied in the selected range, each hour as for the peak: 100% is no change, 0% is a standard deviation of half the average or more. Hours without hashrate are left out. |

Fleet and pool hashrate are two different measurements, so they do not match exactly.

A miner that reports no hashrate or power reading is left out of that number; it does not count as 0. "GH/s per watt" uses only the miners that report both.

## Shares

A miner counts its shares from its last reboot. The number of shares in a time range (also shares per hour and per day, the rejection rate and the chart) is the sum of the increases between readings, miner by miner. After a reboot the new count is added. The first reading of a miner in the range only sets the start.

## Best share

Unit: difficulty (K, M, G, T).

| Name | Source | Definition |
|---|---|---|
| Best share | miners | highest best difficulty any miner reported, in the stored history. Disabled miners count. A device page uses the history of that miner only. |
| Pool best share (all time) | pool | the best-ever value in the latest pool sample |
| Pool best share (range, history) | pool | the best share the pool reported in the selected range or sample |

Overview and Mining show the miners' value, with the pool's value below it. A miner can reset its own record after a reboot (Avalon does), which is why the history is used. History older than your retention setting is deleted, so a record that old can disappear.

## Efficiency

Unit: **J/TH** (joules for each terahash). Lower is better.

`efficiency = power in W / hashrate in TH/s`

- One miner: its latest power and hashrate readings.
- Fleet: total power divided by total hashrate, over the [counted miners](#current-fleet-values) that report both.
- A miner without a hashrate (0 counts as none) or without a power reading has no efficiency ("—").

**Performance** on a device page is a different number: hashrate as a percent of the miner's expected hashrate.

## Lost hashrate

Analytics → Performance divides the range into time slots of 10 minutes (longer with a polling interval above 5 minutes) and compares each slot with the normal hashrate of the miner.

| Name | Definition |
|---|---|
| Normal hashrate | the expected hashrate the miner reports, at the time of the slot. Only Bitaxe miners report one. For the others: the median of their daily averages over the last 30 days, or over the selected range when it is longer. This needs 3 days of readings. For a miner that has been offline for weeks: the 30 days before it stopped. |
| Offline | the normal hashrate of the slots without a reading |
| Slow | how far the average of the other slots is below normal, also when mining was paused |
| Reached | 100% minus offline minus slow |

- A miner counts from its first reading. Disabled miners are left out. When you enable a miner again, the time it was disabled counts as offline, because MinerSentinel does not store when that was.
- A slot in which no miner and no pool was read is left out, because then the collector was not running. With one miner and no pool this cannot be known, so it counts as offline.
- Hashrate above normal is not shown as more than 100%, and does not make up for time offline.
- A loss below 5% is not counted as "below normal", because hashrate always moves a little.
- The usual hashrate follows the miner. After a change of the Avalon work mode it needs about two weeks. In the same way, a miner that has been slow for more than about two weeks, for example with a broken hash board, looks normal again. Compare it with the value of the manufacturer.
- After a change from a slow to a fast polling interval, a reading from before counts until the next poll of that time.

## Before and after a change

- Changes of frequency, core voltage and firmware are found in the readings, also when they were made on the miner itself. Fan, work mode and tuning profile changes are known only when they were made in MinerSentinel, by you or by auto-tune. An Avalon sets its frequency itself, so its frequency is not a change. The core voltage is known for Bitaxe miners.
- Changes less than 2 hours apart, such as an auto-tune run, are one change.
- The averages cover up to 7 days on each side, without the first hour after the change, and stop at the next change. Only readings with a hashrate count.
- Each side needs 6 hours of readings.
- The list is calculated at most every 10 minutes.

## Miners and pool

Both numbers are averages of the time slots that have a reading from the miners and from the pool. At least 22 hours are needed. A miner that mines to another address or to another known pool is not counted. The pool estimates the hashrate from the shares it receives, so a difference of a few percent is normal.

## Energy

- **Energy used**: for each time slot with a power reading, the average power times the length of the slot. Without a reading nothing is added. A miner that reports no power is named below the list.
- **The period before** is shown only when both periods have readings for at least 90% of the time.
- **Cost**: the energy times your price. With a second price, each slot has the price of its time of day, in the time zone of your browser.
- Costs for a day, a month and a year, and the weekly summary, use the average of the two prices, weighted by their hours.

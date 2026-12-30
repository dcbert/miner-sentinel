# Alerts

Set up channels and rules in **Settings → Alerts**. Every alert is also written to [Activity](./activity), with or without a channel.

The page has three parts: where to send alerts, what to send, and when.

## Channels

Each channel is one row with its state: **Not set up**, **On**, **Off** or **Last test failed** (until you leave the page). Click the row to open its form, then turn on **Send alerts to …** and save. While no channel is on, the page says that alerts are only saved in Activity.

| Channel | What you enter | Notes |
|---|---|---|
| Telegram | bot token (create a bot with @BotFather) and chat ID (@userinfobot can tell you yours) | |
| Discord | channel webhook URL | |
| ntfy | full topic URL, e.g. `https://ntfy.sh/your-topic`, optional access token | priority 3 / 4 / 5 for info / warning / critical. Easiest on Umbrel |
| Gotify | server URL and app token | both required |
| Webhook | any URL that accepts a JSON POST | body: `{"source": "minersentinel", "title", "message", "severity", "event_key"}` |

Each form has a **Send test message** button. It uses the values in the form, so you can test before you save or enable the channel.

Tokens and webhook URLs are **write-only**: after saving, the app only shows that they are saved. **Change** enters a new value. To delete a saved value, click **Remove**, then **Save**. To stop a channel, turn it off.

::: tip Environment variables
Channels can also take their values from environment variables (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL`, `NTFY_URL`, `NTFY_TOKEN`, `GOTIFY_URL`, `GOTIFY_TOKEN`, `ALERT_WEBHOOK_URL`). They are used only when the channel is **on** and no value is saved in Settings. A channel that is off never sends, whatever the environment holds.
:::

## Rules

All rules except **Near miss** are on by default. Under **What to send** they are grouped into Miners, Records, and Pool and collector. Turn each on or off with its switch, and change the limits inside its sentence:

| Alert | Severity | Fires when | Thresholds (default, allowed range) |
|---|---|---|---|
| Miner offline | critical | a miner that was reachable stops answering (once per outage) | |
| Miner back online | info | an offline miner answers again; closes the offline alert | |
| Hashrate stagnation | warning | the last N readings are all within a small band | N = 3 (2–20), band 0.1 GH/s (0–100) |
| Auto-restart on stagnation | warning | restarts the miner when stagnation is found (not NerdNOS, and not while auto-tune works on it) | |
| New best difficulty | info | best difficulty improves by at least the given percent | 5 % (0–100) |
| High temperature | critical | the last N readings are all at or above the limit; closes when it drops | 80 °C (40–120), N = 2 (1–20) |
| Fan not spinning | critical | fan at 50 RPM or less while hashing | fixed |
| Hashrate below expected | warning | hashrate below the expected value by more than the percent (Bitaxe, and Avalon with Mujina firmware) | 30 % (5–95) |
| Pool stats unavailable | warning | the pool fetch failed, or no pool data for the given minutes; closes when fresh data arrives | 30 min (5–1440) |
| Collector unhealthy | critical | a collection cycle for a whole make or the pool fails; closes on the next clean cycle. An offline miner does not raise it | |
| Block found | critical | a new best share reaches the network difficulty, or the miner's found-block counter goes up. The app shows a banner until you acknowledge it | |
| Near miss (off by default) | info | a new best share reaches the given percent of the network difficulty | 10 % (0.1–99) |

## Weekly summary

Off by default. Turn it on in **Settings → Alerts** to get one message a week on your channels with the last 7 days:

| Value | How it is computed |
|---|---|
| Average hashrate | each enabled miner's average reading, reduced by the time it did not answer, then added up |
| Uptime | for the fleet and for each miner (up to 15, long names are cut), as described in [Uptime](./dashboards#uptime) |
| Best share | the highest best difficulty the miners reported in these 7 days (a miner's all-time best can be older) |
| Energy and cost | average measured power × answered time, times your price from **Settings → Data & costs** |

The data service checks every hour. The first message comes within an hour after you turn it on, then one every 7 days, also after a restart. Quiet hours and missing data delay it. If no channel accepts the message, it is tried again an hour later. It does not appear in Activity.

## Repeats and quiet hours

- An open problem is not sent again until the minutes under **When → Repeat** have passed (default 60, 5–1440). Acknowledged alerts are not sent again; snoozed alerts send nothing until the snooze ends.
- **Quiet hours** under **When** (off by default, 22:00–07:00) hold back non-critical messages. They use the server's local time.
- New best difficulty, block found, near miss and back online are highlights. Device controls are listed under **All**. None of them counts as an open problem.

## Block found and near miss

- Only a change between two polls raises an alert. The first reading of a miner (a new miner, or after MinerSentinel restarts) only records where it stands. A block found while MinerSentinel was stopped is not reported. A share that goes up while the network difficulty is not known is checked again on later polls. If no channel accepts a block found message, it is sent again on later polls for up to 24 hours; a restart of MinerSentinel drops it.
- The network difficulty comes from the miner when it reports one. Otherwise MinerSentinel asks `mempool.space` for the Bitcoin difficulty when a best share goes up. The request carries no data about you or your miners. If that fails, the value saved by **Analytics** is used when it is less than 24 hours old. With no recent value, best shares raise no alert.
- A share that reaches the difficulty is a *possible* block. Check your pool to confirm it.
- If you mine another chain (for example Bitcoin Cash) with a miner that does not report the network difficulty, a block there is only found through the miner's block counter.

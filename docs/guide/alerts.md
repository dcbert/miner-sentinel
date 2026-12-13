# Alerts

Set up channels and rules in **Settings → Notifications**. Every alert is also written to [Activity](./activity), with or without a channel.

## Channels

| Channel | What you enter | Notes |
|---|---|---|
| Telegram | bot token (create a bot with @BotFather) and chat ID (@userinfobot can tell you yours) | |
| Discord | channel webhook URL | |
| ntfy | full topic URL, e.g. `https://ntfy.sh/your-topic`, optional access token | priority 3 / 4 / 5 for info / warning / critical. Easiest on Umbrel |
| Gotify | server URL and app token | both required |
| Webhook | any URL that accepts a JSON POST | body: `{"source": "minersentinel", "title", "message", "severity", "event_key"}` |

Each channel has a **test** button. It uses the values in the form, so you can test before you save or enable the channel.

Tokens and webhook URLs are **write-only**: after saving, the app only shows that they are set. Saving an empty field keeps the old value. To delete a saved value, click the **trash** button next to it, then **Save**. To stop a channel, turn it off.

::: tip Environment variables
Channels can also take their values from environment variables (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL`, `NTFY_URL`, `NTFY_TOKEN`, `GOTIFY_URL`, `GOTIFY_TOKEN`, `ALERT_WEBHOOK_URL`). They are used only when the channel is **on** and no value is saved in Settings. A channel that is off never sends, whatever the environment holds.
:::

## Rules

All rules are on by default. Turn each on or off, and tune the thresholds:

| Alert | Severity | Fires when | Thresholds (default, allowed range) |
|---|---|---|---|
| Device offline | critical | a miner that was reachable stops answering (once per outage) | |
| Device back online | info | an offline miner answers again; closes the offline alert | |
| Hashrate stagnation | warning | the last N readings are all within a small band | N = 3 (2–20), band 0.1 GH/s (0–100) |
| Auto-restart on stagnation | warning | restarts the miner when stagnation is found (not NerdNOS) | |
| New best difficulty | info | best difficulty improves by at least the given percent | 5 % (0–100) |
| High temperature | critical | the last N readings are all at or above the limit; closes when it drops | 80 °C (40–120), N = 2 (1–20) |
| Fan not spinning | critical | fan at 50 RPM or less while hashing | fixed |
| Hashrate below expected | warning | hashrate below the expected value by more than the percent (Bitaxe only) | 30 % (5–95) |
| Pool stats unavailable | warning | the pool fetch failed, or no pool data for the given minutes | 30 min (5–1440) |
| Collector unhealthy | critical | a collection cycle for a whole make or the pool fails; closes on the next clean cycle. An offline miner does not raise it | |

## Repeats and quiet hours

- An open problem is not sent again until **Re-alert (minutes)** have passed (default 60, 5–1440). Acknowledged alerts are not sent again; snoozed alerts send nothing until the snooze ends.
- **Quiet hours** (off by default, 22:00–07:00) hold back non-critical messages. They use the server's local time.
- New best difficulty, back online and control actions are highlights: they appear in Activity but never count as open problems.

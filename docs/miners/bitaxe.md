# Bitaxe and NerdQAxe

Make: **Bitaxe**. Covers miners running AxeOS: Bitaxe, NerdQAxe (add it as Bitaxe) and similar forks.

## Connection

- HTTP on port 80. MinerSentinel reads `GET http://<ip>/api/system/info`.
- Discover LAN finds it (it answers on `/api/system/info`).

## Collected

| Value | AxeOS field | Stored as |
|---|---|---|
| Hashrate | `hashRate` | GH/s |
| Expected hashrate | `expectedHashrate` | GH/s (enables the "below expected" alert) |
| Best difficulty, session best | `bestDiff`, `bestSessionDiff` | number |
| Shares | `sharesAccepted`, `sharesRejected` | count |
| Uptime | `uptimeSeconds` | seconds |
| Pool, fallback pool | `stratumURL`, `stratumUser`, `fallbackStratumURL` | text |
| Temperature | `temp` | °C |
| Power | `power` | W |
| Fan | `fanrpm`, `fanspeed` | RPM, % |
| Voltage | `voltage` | V (AxeOS reports mV) |
| Frequency | `frequency` | MHz |
| System | `hostname`, `macAddr`, `version`, `ssid`, `wifiRSSI` | text |

Blocks found is always 0 for this make.

## Controls

| Control | What it does |
|---|---|
| Reboot | `POST /api/system/restart` |
| Fan | auto, or a fixed 0–100 % |
| Frequency | sets MHz from the miner's own option list (`GET /api/system/asic`). Values outside the list's range are refused |
| Voltage | sets core voltage in mV from the same list, with the same refusal. Absolute limits are used when the firmware reports them |
| Auto-tune | steps through the option pairs and applies the best one. See [Device controls](../guide/controls#auto-tune) |
| Pause / resume | standby without a reboot. Older firmware without it answers "not supported" |
| Pool | sets stratum URL, user and password, then reboots |

See [Device controls](../guide/controls).

## Known limits

- The device's port setting is used by controls but not by data collection, which always uses port 80.

# NerdNOS

Make: **NerdNOS** (Metal Edition). Its API uses different field names from AxeOS, so it has its own make.

## Connection

- HTTP on port 80. MinerSentinel tries `/api/status`, then `/api/system/status`, then `/status`, and uses the first that answers.
- **Add it by hand.** Discover LAN does not find it.

## Collected

Several spellings of each field are accepted:

| Value | Accepted fields | Stored as |
|---|---|---|
| Hashrate | `hashrate_ghs`, `hashRate`, `hashrate` | GH/s |
| Temperature | `temperature_c`, `temp`, `temperature` | °C |
| Best difficulty | `bestDifficulty`, `best_difficulty`, `bestDiff` | number |
| Shares | `shares_a` / `sharesAccepted`, `shares_r` / `sharesRejected` | count |
| Power | `power_watts`, `power` | W |
| Uptime | `uptime_seconds`, `uptimeSeconds` | seconds |
| Pool | `pool_url` or `stratumURL`, `pool_user` or `stratumUser` | text |
| Fan | `fan_rpm`, `fanrpm` | RPM |
| Voltage, frequency | `voltage`, `frequency` | as reported, MHz |

Other simple fields are kept in the device details.

## Controls

None: NerdNOS has no documented control API. Auto-restart on stagnation is skipped for the same reason. The "Fan not spinning" alert works only when the firmware reports a fan speed; a missing or 0 value is ignored.

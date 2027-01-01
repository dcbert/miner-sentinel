# API

The web app uses a REST API under **`/api/`**. It uses session login with CSRF protection: call `GET /api/auth/csrf/`, then `POST /api/auth/login/`, and send the `X-CSRFToken` header on every change.

Only admins can add, change, test or control miners and read or change the settings. For other users these requests get `403`.

There are no per-make APIs: use the endpoints below and filter by `make`.

## Authentication

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/auth/csrf/` | sets the CSRF cookie |
| POST | `/api/auth/login/` | logs in (`username`, `password`). Send JSON: form posts get `415`, and requests from another web site get `403` |
| POST | `/api/auth/logout/` | logs out |
| GET | `/api/auth/user/` | the current user, with `role` (`admin` or `user`) and `must_change_password` |
| PATCH | `/api/auth/user/` | changes your username (`username`, `current_password`) |
| POST | `/api/auth/password/` | changes your password (`current_password`, `new_password`) |

### Users (admins only)

Each change needs `admin_password`, the password of the admin who sends it.

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/users/` | lists the users |
| POST | `/api/users/` | adds a user (`username`, `role`); returns `temporary_password` once |
| PATCH | `/api/users/<id>/` | changes `role` |
| DELETE | `/api/users/<id>/` | removes the user |
| POST | `/api/users/<id>/reset-password/` | returns `temporary_password` once |

Answers to know:

- `400` with `errors`, one list of messages per field.
- `409` when your password was changed while you changed it.
- `429` with `Retry-After` after 5 wrong passwords, on login and on every request that asks for a password.
- `403` with `"code": "password_change_required"` on every endpoint while the user must choose a new password.

## Devices and data

| Method | Endpoint | What it does |
|---|---|---|
| GET, POST | `/api/devices/` | device registry (`?make=`, `?active_only=true`) |
| GET, PUT, PATCH, DELETE | `/api/devices/<id>/` | one device |
| GET | `/api/devices/<make>/<device_id>/details/` | mining, hardware, system and trends for one device |
| GET | `/api/devices/<make>/<device_id>/capabilities/` | which controls the device supports. `pool_restarts` is `false` when a pool change needs no reboot (Avalon with Mujina firmware) |
| GET | `/api/devices/<make>/<device_id>/diagnostics/` | `{ok, text}`: a bug report with the raw miner reply, private values removed |
| POST | `/api/devices/<make>/<device_id>/control/` | run a control (`reboot`, `fan`, `frequency`, `voltage`, `pause`, `resume`, `set_pool`, `workmode`, `profile`); refused with 409 when the device is offline |
| POST | `/api/devices/discover/` | LAN discovery |
| POST | `/api/devices/test-connection/` | probe an address before you save it: `{"make", "ip_address", "port"?}` returns `{"ok": true, "model", "firmware", ...}` or `{"ok": false, "error"}`. `POST /api/devices/` does not run it |
| GET | `/api/mining/`, `/api/mining/latest/` | mining history, latest row per device |
| GET | `/api/hardware/`, `/api/hardware/latest/` | hardware history, latest row per device |
| GET | `/api/pool/`, `/api/pool/latest/`, `/api/pool/hashrate_trend/`, `/api/pool/statistics/` | pool data |
| GET | `/api/pool/stratum-compare/` | miners' stratum compared with the selected pool |
| GET | `/api/miners/summary/` | fleet totals and the latest reading of every miner, see [Miner summary](#miner-summary) |
| GET | `/api/metrics/best-share/` | best share from the miners (`device`) and from the pool (`pool`), see [Metrics](../guide/metrics#best-share) |

### Miner summary

`GET /api/miners/summary/` returns:

| Field | Meaning |
|---|---|
| `newest_sample_at` | time of the newest reading of an enabled miner, or `null` |
| `polling_interval_minutes` | how often the miners are polled |
| `temperature_limit_c` | the temperature limit of the high temperature alert |
| `fleet.enabled`, `online`, `offline`, `disabled` | number of miners. `online` is enabled and not offline, so it includes stale miners |
| `fleet.hashrate_ghs`, `expected_hashrate_ghs`, `power_watts`, `efficiency_j_per_th`, `energy_cost_per_day` | [current fleet values](../guide/metrics#current-fleet-values), `null` without data. The cost uses your energy rate, and is `null` when the rate is 0 |
| `fleet.energy_currency` | currency of the cost |
| `miners[]` | every miner, sorted by name: `id`, `make`, `device_id`, `name`, `ip_address`, `is_active`, `last_seen_at`, `error_message`, `recorded_at`, `hashrate_ghs`, `expected_hashrate_ghs`, `temperature_c`, `power_watts`, `efficiency_j_per_th`, `shares_accepted`, `best_difficulty`, `sparkline` |

The values of a miner are its latest reading, also when it is offline; a missing value is `null`. `best_difficulty` is the highest in the stored history. `sparkline` has 24 hourly averages of the hashrate in GH/s, oldest first; the last one is the current hour and `null` means no data.

### Long ranges

For a range of more than 48 hours these endpoints return one row per [time bucket](../guide/dashboards#long-ranges) (1, 4 or 24 hours). `*_min` and `*_max` hold the lowest and highest value.

| Endpoint | What changes |
|---|---|
| `/api/devices/<make>/<device_id>/details/` | `bucket_hours` (null for short ranges). `hashrate_trend_24h` adds `hashrate_ghs_min`/`_max`; `temperature_trend_24h` adds `temperature_c_min`/`_max` and `power_watts_min`/`_max`. `recorded_at` is the start of the bucket |
| `/api/pool/hashrate_trend/` | each row adds `bucket_hours`, `hashrate_1m_ghs_min` and `hashrate_1m_ghs_max`. `shares` and `best_share` are the highest value in the bucket |
| `/api/overview/analytics/` | `trends.bucket_hours` (1 for short ranges). `trends.hourly_hashrate` and `trends.hourly_hardware` add `_min`/`_max`; `hour` is the start of the bucket |
| `/api/analytics/detailed/` | `energy_analysis.bucket_hours` (1 for short ranges). `energy_analysis.power_trend` adds `_min`/`_max` |

## Analytics, Activity and settings

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/analytics/performance/`, `/api/analytics/energy/` | [lost hashrate](../guide/metrics#lost-hashrate) with the pool comparison, and [energy used](../guide/metrics#energy), for a time range; `tz` is the time zone of days and prices, for example `Europe/Rome` |
| GET | `/api/analytics/changes/`, `/api/analytics/settings/` | [changes](../guide/metrics#before-and-after-a-change) with the averages before and after, and the averages at each setting, over the last 90 days |
| GET | `/api/overview/analytics/`, `/api/analytics/detailed/` | fleet and detailed analytics; a value with no data is `null`, not 0 (see below) |
| GET | `/api/activity/` | the Activity journal (`?open=`, `?kind=problem\|highlight\|all`). `block_found` keeps severity `critical` but is not in `kind=problem`, `open_count` or `critical_open_count`; it is in `all` and `highlight`. `?since=` and `?until=` (ISO 8601) limit the events by creation time for every kind; they do not change the counts, and an invalid value is ignored |
| POST | `/api/activity/<id>/acknowledge/`, `/snooze/`, `/resolve/` | close, snooze (`{"minutes": N}`, 5–1440) or resolve an alert |
| GET | `/api/advisor/` | Advisor suggestions |
| GET | `/api/export/inventory.csv` | device list as CSV (`?alerts=true` adds Activity) |
| GET | `/api/uptime/` | uptime per device for `24h`, `7d` and `30d` (`?make=`, `?device_id=`): `uptime_percent` (`null` when unknown), `answered_slots`, `expected_slots`, `excluded_slots`; see [Uptime](../guide/dashboards#uptime) |
| GET | `/api/firmware/` | installed and latest firmware per active device (`state`, `latest_version`, `release_url`, `published_at`, `checked_at`) and `updates_available` |
| GET, POST | `/api/settings/collector/` | read or change settings (includes `firmware_check_enabled`) |
| GET | `/api/settings/collector/status/` | collector health: `status`, `devices_answered` and `devices_total` of the last poll, `poll_running`, `last_poll` |
| POST | `/api/settings/collector/poll/` | start a collection now; answers `202` with `poll_id` at once |
| POST | `/api/settings/collector/test-telegram/`, `test-discord/`, `test-push/` | send a test alert |
| GET | `/api/settings/push-channels/` | status of ntfy, Gotify and webhook |
| GET, POST | `/api/settings/network-data/`, `/api/settings/network-data/refresh/` | cached BTC price and network hashrate; values are `null` until fetched, `stale` is `true` after one hour or when a value has no fetch time. The refresh lists every failed source in `errors` |

### Analytics values

- Share totals, rates and `trends.hourly_hashrate[].shares` are [increases of the miner counters](../guide/metrics#shares), not sums of samples. `mining.current` still holds the lifetime counters.
- `mining.period.fleet_peak_hashrate_ghs` is `null` without data.
- `trends.hourly_hardware` and `energy_analysis.power_trend`: `temperature_c` is the mean and `power_watts` the sum of the miners with a value, `null` when none has one. The same applies to `avg_efficiency_j_per_th`, `avg_power_watts` and `avg_temperature_c` in `efficiency_trends`. An efficiency of 0 means no data.
- `pool.current.hashrate_7d` (string, for example `"1.5T"`) is `null` when the pool does not report it.
- `cost_analysis.mining_revenue` is always in USD (`revenue_currency: "USD"`). Costs are in the energy currency. When that is not USD, every field of `profitability` is `null`.

## Data service (internal)

Port 5000 inside the Docker network, not published: `GET /health`, `GET /status`, `POST /poll`, `POST /settings/reload`, `POST /control`, `GET /diagnostics`, `POST /discover`, `POST /test-connection`.

### Collector status and manual poll

`status` is `starting`, `healthy`, `degraded` (a collector or the pool failed), `unhealthy` (no enabled device answered the last poll) or `no_devices`. `devices_total` counts the enabled devices and `devices_answered` those that answered. Both are `null` before the first poll. `GET /health` only tells that the service runs, so powered-off miners do not make it fail.

A manual poll runs in the background. Only one poll runs at a time: if one is already running, one more poll follows it, and a scheduled poll is skipped. The result is ready when `last_poll.id` is at least the `poll_id` you received. `last_poll.outcome` is `success`, `partial`, `failed` or `no_devices`.

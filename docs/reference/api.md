# API

The web app uses a REST API under **`/api/`**. It uses session login with CSRF protection: call `GET /api/auth/csrf/`, then `POST /api/auth/login/`, and send the `X-CSRFToken` header on every change.

There are no per-make APIs: use the endpoints below and filter by `make`.

## Authentication

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/auth/csrf/` | sets the CSRF cookie |
| POST | `/api/auth/login/` | logs in (`username`, `password`) |
| POST | `/api/auth/logout/` | logs out |
| GET | `/api/auth/user/` | the current user |

## Devices and data

| Method | Endpoint | What it does |
|---|---|---|
| GET, POST | `/api/devices/` | device registry (`?make=`, `?active_only=true`) |
| GET, PUT, PATCH, DELETE | `/api/devices/<id>/` | one device |
| GET | `/api/devices/<make>/<device_id>/details/` | mining, hardware, system and trends for one device |
| GET | `/api/devices/<make>/<device_id>/capabilities/` | which controls the device supports |
| POST | `/api/devices/<make>/<device_id>/control/` | run a control (`reboot`, `fan`, `frequency`, `voltage`, `pause`, `resume`, `set_pool`, `workmode`); refused with 409 when the device is offline |
| POST | `/api/devices/discover/` | LAN discovery |
| GET | `/api/mining/`, `/api/mining/latest/` | mining history, latest row per device |
| GET | `/api/hardware/`, `/api/hardware/latest/` | hardware history, latest row per device |
| GET | `/api/pool/`, `/api/pool/latest/`, `/api/pool/hashrate_trend/`, `/api/pool/statistics/` | pool data |
| GET | `/api/pool/stratum-compare/` | miners' stratum compared with the selected pool |

## Analytics, Activity and settings

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/overview/analytics/`, `/api/analytics/detailed/` | fleet and detailed analytics |
| GET | `/api/activity/` | the Activity journal (`?open=`, `?kind=problem\|highlight\|all`) |
| POST | `/api/activity/<id>/acknowledge/`, `/snooze/`, `/resolve/` | close, snooze (`{"minutes": N}`, 5–1440) or resolve an alert |
| GET | `/api/advisor/` | Advisor suggestions |
| GET | `/api/export/inventory.csv` | device list as CSV (`?alerts=true` adds Activity) |
| GET | `/api/firmware/` | installed and latest firmware per active device (`state`, `latest_version`, `release_url`, `published_at`, `checked_at`) and `updates_available` |
| GET, POST | `/api/settings/collector/` | read or change settings (includes `firmware_check_enabled`) |
| GET | `/api/settings/collector/status/` | collector health |
| POST | `/api/settings/collector/poll/` | run a collection now |
| POST | `/api/settings/collector/test-telegram/`, `test-discord/`, `test-push/` | send a test alert |
| GET | `/api/settings/push-channels/` | status of ntfy, Gotify and webhook |
| GET, POST | `/api/settings/network-data/`, `/api/settings/network-data/refresh/` | cached BTC price and network hashrate |

## Data service (internal)

Port 5000 inside the Docker network, not published: `GET /health`, `GET /status`, `POST /poll`, `POST /settings/reload`, `POST /control`, `POST /discover`.

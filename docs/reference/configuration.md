# Configuration

Most settings live in the app (**Settings**) and are stored in the database. A few are environment variables, set in `.env` for Docker.

## In the app: Settings

Settings has six tabs: Devices, Pool, Alerts, Data & costs, Appearance and About. Each tab has its own address, for example `/settings?tab=pool`. A tab with unsaved changes shows a Save / Discard bar at the bottom. The values below are on **Pool** and **Data & costs**.

| Setting | Default | Range |
|---|---|---|
| Polling Interval (minutes) | 2 on a new install (from `POLLING_INTERVAL_MINUTES`). Older installs keep their stored value, often 15: change it here | 1–60. Home fleets: 1–2 |
| Device Check Interval (minutes): how often the miner list is reloaded | 5 | 1–30 |
| Mining Pool and pool addresses | CKPool | see [Pools](../guide/pools) |
| Energy Rate (per kWh) | 0.12 | |
| Currency | USD | USD, EUR, GBP, CHF (display symbol only; the BTC price is in USD) |
| Show Revenue Statistics | on | |
| Metrics retention (days) | 90 | 0–3650, 0 = keep forever |
| Alert retention (days): resolved Activity entries | 0 (forever) | 0–3650 |
| Check for firmware updates: asks api.github.com for the latest release every 12 hours | on | on or off, see [Firmware updates](../guide/dashboards#firmware-updates) |

Changes apply on the next poll, or within 2 minutes.

Notification channels, rules, re-alert interval and quiet hours are in **Settings → Alerts**, see [Alerts](../guide/alerts). Rule durations are shown in minutes, based on the polling interval.

## Environment variables (Docker)

| Variable | Default | Meaning |
|---|---|---|
| `SECRET_KEY` | an insecure placeholder | Django secret; **set a long random value** |
| `DEBUG` | `False` | Django debug mode |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | host names and IPs the app is opened with; add the server IP for other computers |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | web app addresses allowed to call the API |
| `CSRF_TRUSTED_ORIGINS` | `http://localhost:3000` | only needed behind another reverse proxy (for example HTTPS): the public address, such as `https://miners.example.com` |
| `COOKIE_SECURE` | `False` | set `True` when you serve the app over HTTPS |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` | `minersentinel`, `minersentinel`, `changeme`, `postgres`, `5432` | database connection, read by the API and the data service |
| `MINERSENTINEL_VERSION` | `latest` | image tag used by `docker-compose.prod.yml`, for example `v1.2.0` |
| `DEFAULT_USERNAME`, `DEFAULT_PASSWORD`, `DEFAULT_EMAIL` | `satoshi`, `21millionBTC!`, `satoshi@example.com` | first admin user, created on the **first** start only. The production compose has no default password: `DEFAULT_PASSWORD` is required |
| `DATA_SERVICE_URL` | `http://data-service:5000` | where the API reaches the data service |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL`, `NTFY_URL`, `NTFY_TOKEN`, `GOTIFY_URL`, `GOTIFY_TOKEN`, `ALERT_WEBHOOK_URL` | empty | fallback values for alert channels, see [Alerts](../guide/alerts) |
| `VITE_API_BASE_URL` | `http://localhost:8000` | API address for the frontend development server |

`POLLING_INTERVAL_MINUTES`, `DEVICE_CHECK_INTERVAL_MINUTES`, `CKPOOL_ADDRESS`, `CKPOOL_URL` and `TELEGRAM_*` in `.env` only seed the settings when the database is first created; after that, change them in the app.

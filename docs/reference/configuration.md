# Configuration

Most settings live in the app (**Settings**) and are stored in the database. A few are environment variables, set in `.env` for Docker.

## In the app: Settings

Settings has seven tabs: Miners, Pool, Alerts, Data & costs, Users, Appearance and About. Each tab has its own address, for example `/settings?tab=pool`. A tab with unsaved changes shows a Save / Discard bar at the bottom. The values below are on **Pool** and **Data & costs**.

| Setting | Default | Range |
|---|---|---|
| Polling interval (minutes) | 2 on a new install (from `POLLING_INTERVAL_MINUTES`). Older installs keep their stored value, often 15: change it here | 1–60. Home fleets: 1–2 |
| Look for changed miners every (minutes): how often the miner list is reloaded | 5 | 1–30 |
| Mining pool and pool addresses | CKPool | see [Pools](../guide/pools) |
| Electricity price (per kWh) | 0.12 | |
| Second price (price, start, end) | off | a price for a part of the day, such as a night price; the times are local times |
| Currency | USD | USD, EUR, GBP, CHF (display symbol only; the BTC price is in USD) |
| Show revenue statistics | on | |
| Keep history for (days) | 90 | 0–3650, 0 = keep forever |
| Keep resolved alerts for (days): resolved Activity entries | 0 (forever) | 0–3650 |
| Check for firmware updates: asks api.github.com for the latest release every 12 hours | on | on or off, see [Firmware updates](../guide/dashboards#firmware-updates) |

Changes apply on the next poll, or within 2 minutes.

If the settings cannot be loaded, the page says so and offers **Retry**. It never shows default values instead of your saved ones.

Notification channels, rules, re-alert interval and quiet hours are in **Settings → Alerts**, see [Alerts](../guide/alerts). Rule durations are shown in minutes, based on the polling interval.

## Environment variables (Docker)

| Variable | Default | Meaning |
|---|---|---|
| `SECRET_KEY` | an insecure placeholder | Django secret; **set a long random value** |
| `DEBUG` | `False` | Django debug mode |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | host names and IPs the app is opened with; add the server IP for other computers |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | web app addresses allowed to call the API |
| `CSRF_TRUSTED_ORIGINS` | `http://localhost:3000` | only needed when a proxy changes the `Host` header: the public address, such as `https://miners.example.com`. A request whose `Origin` has the same host and port as `Host` is accepted without it |
| `COOKIE_SECURE` | `False` | set `True` when you serve the app over HTTPS |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` | `minersentinel`, `minersentinel`, `changeme`, `postgres`, `5432` | database connection, read by the API and the data service |
| `MINERSENTINEL_VERSION` | `latest` | image tag used by `docker-compose.prod.yml`, for example `v1.2.0` |
| `DEFAULT_USERNAME`, `DEFAULT_PASSWORD`, `DEFAULT_EMAIL` | `satoshi`, `21millionBTC!`, `satoshi@example.com` | first admin, created only while the database has **no user at all**; later they have no effect. The public default password must be changed after the first login. The production compose has no default password: `DEFAULT_PASSWORD` is required |
| `DATA_SERVICE_URL` | `http://data-service:5000` | where the API reaches the data service |
| `BACKEND_HOST` | `backend` | host name of the API container, read by the production web app image (port 8000) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL`, `NTFY_URL`, `NTFY_TOKEN`, `GOTIFY_URL`, `GOTIFY_TOKEN`, `ALERT_WEBHOOK_URL` | empty | fallback values for alert channels, see [Alerts](../guide/alerts) |
| `VITE_API_BASE_URL` | `http://localhost:8000` | API address for the frontend development server |

PostgreSQL is published on `127.0.0.1:5432` only. To open it to other computers, change the `ports` line of `postgres` in `docker-compose.yml` to `"5432:5432"`.

`POLLING_INTERVAL_MINUTES`, `DEVICE_CHECK_INTERVAL_MINUTES`, `CKPOOL_ADDRESS`, `CKPOOL_URL` and `TELEGRAM_*` in `.env` only seed the settings when the database is first created; after that, change them in the app.

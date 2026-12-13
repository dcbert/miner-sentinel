# Architecture

MinerSentinel runs as four services:

| Service | Built with | Role |
|---|---|---|
| Frontend | React 18, Vite, Tailwind, Recharts; nginx in production | dashboards, Activity, controls, settings |
| Backend | Django 5, Django REST Framework, Gunicorn | REST API, login, analytics, passes controls to the data service |
| Data service | Flask, APScheduler | polls miners and the pool, normalizes their data, sends alerts, runs controls and discovery |
| Database | PostgreSQL | devices, metrics, settings, Activity |

```
browser ──► frontend ──/api──► backend ──► PostgreSQL ◄── data service ──► miners (HTTP / TCP 4028)
                                   │                            ├──► pool API
                                   └──── controls, discovery ──►┘   └──► Telegram, Discord, ntfy, Gotify, webhook
```

## How data flows

1. You add miners (with their make) and choose a pool and alert channels in the app.
2. The data service loads the settings and active miners, polls on the polling interval, turns each make's reply into the same normalized values, and writes them to the database.
3. It reloads the miner list on the device check interval, and the settings every 2 minutes, so changes need no restart.
4. The frontend reads everything through the backend API (`/api/devices/`, `/api/mining/`, `/api/hardware/`, `/api/pool/`, `/api/activity/`, analytics).

## Code layout

```
backend/        Django project and the api app (models, views, migrations, tests)
data-service/   collectors/ (one per make and pool), control/ (control adapters, capabilities,
                discovery), notifications/ (channels, rules, health checks), tests/
frontend/       React app; src/pages/ holds Overview, Mining, Analytics, Activity, Settings, Device details
docs/           this site
umbrel/         Umbrel App Store package
```

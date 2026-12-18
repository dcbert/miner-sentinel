# Changelog

All notable changes to MinerSentinel are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Firmware update check** — the device page shows the installed firmware and whether a newer release exists (Bitaxe and NerdQAxe from GitHub, Avalon shows the installed version only). Mining shows an **Update** marker and Overview a "N firmware updates" chip. The check runs at most every 12 hours and can be turned off in Settings → Data & costs. New endpoint `GET /api/firmware/`.

## [1.2.1] - 2026-12-15

Bug-fix release: Avalon Q support, Umbrel installs now use their own secret key, and a batch of fixes for ports, alerts, discovery and the Docker setup. Adds a documentation site.

### Added

- **Documentation site** — VitePress site with setup guides, one page per supported miner, alerts, controls, troubleshooting and reference, published at https://dcbert.github.io/miner-sentinel/ (#38, #58).
- **Remove saved notification secrets** — Settings → Notifications gets a **Remove** button for the saved Telegram token, Discord webhook, ntfy token, Gotify token and webhook URL; the API accepts `clear_secrets` (#54, GH-44).
- **Subnet field for Discover LAN** — optional subnet input (e.g. `192.168.0.0/24`) next to **Discover LAN** (#56, GH-41).

### Fixed

- **Avalon Q** — temperature, power, fan, frequency and voltage were always 0. The collector now reads the Q's `MM ID0:Summary` and `HBinfo` estats fields; Avalon Nano 3/3S output is unchanged. Memory % on the Q is not verified yet (#36, GH-35).
- **Umbrel secret key** — Umbrel installs ran with the public default Django secret key because `DJANGO_SECRET_KEY` and `DJANGO_DEBUG` were ignored; they are now read as fallbacks. The key changes once on upgrade, so everyone is logged out once and has to log in again; no data is lost (#49, GH-39).
- **Device port** — the Bitaxe, NMAxe and NerdNOS collectors and the Avalon stall restart now use the port set on the device (#52, GH-42).
- **Telegram** — no more Telegram alerts when Telegram is disabled in Settings, even if the `TELEGRAM_*` environment variables are set. An install that relied only on those variables must now set `TELEGRAM_ENABLED=true` (#51, GH-43).
- **Polling interval** — new installs poll every 2 minutes instead of 15; existing installs keep their stored value (#50, GH-45).
- **Advisor** — no longer offers Reboot for offline devices or Fan 100% for devices that went offline, since those actions always failed (#53, GH-47).
- **Discover LAN** — scans the /24 of every registered miner plus the typed subnet, instead of the author's hardcoded `192.168.1.0/24`; subnets larger than /24 or invalid ones return a clear 400 (#56, GH-41).
- **docker-compose.prod.yml** — uses the published `dcbert/minersentinel-*` images, working healthchecks, a login on first start, and waits for the backend migrations before starting the data service (#55, GH-46).
- **Docker dev setup** — API calls go through the dev server proxy, so the app works when opened from another computer, and the dev server no longer crashes on first load with esbuild 0.28 (#48, GH-40).

## [1.2.0] - 2026-09-27

Operator-focused release: in-app Activity and device Controls, two new solo pool collectors, retention and push channels, plus a dependency and container hardening pass.

### Added

- **Activity journal** — persist collector alerts in-app with filters, awareness fields, and an Activity page for fleet events without leaving the dashboard.
- **Device Controls** — MinerWatch-style remote actions (reboot, fan, Bitaxe frequency/voltage presets, Avalon workmode) with capability discovery per make.
- **LAN discovery** — find miners on the local network from Settings to speed up onboarding.
- **Advisor panel** — actionable hints on device views for common health and config issues.
- **Push notification channels** — ntfy, Gotify, and generic webhook support alongside Telegram and Discord.
- **Data retention** — configurable pruning via management command to keep time-series growth under control.
- **BTC PoW Lab pool collector** — hybrid solo public API stats and Settings fields.
- **Parasite Pool collector** — public stats from parasite.space (Bitcoin address) with Settings UI and tests.
- **Operator tutorial** — step-by-step guide at `docs/TUTORIAL.md`, plus refreshed dashboard screenshots.

### Changed

- Notifications settings UI expanded for multi-channel configuration and alert rules.
- Overview and Mining dashboards surface Activity and Controls entry points more clearly.
- Umbrel / compose Postgres image pin updated as part of the security refresh.

### Fixed

- Cleared known HIGH/CRITICAL advisories across app images by upgrading Django to **5.2 LTS**, refreshing frontend dependencies (React Router, Vitest, and related packages), and hardening Dockerfiles.
- Pinned Postgres image digests in compose files for reproducible, digest-locked deploys.
- Vite production builds with esbuild 0.28 by raising the build target to **es2022** (avoids unsupported destructuring downleveling).

### Security

- Library and container vulnerability remediation across backend, frontend, and data-service images (#31).

## [1.1.0] - 2026-08-10

Unified multi-make device registry and shared time-series schema.

### Added

- Canonical `devices` registry with make-aware identity for Bitaxe, Avalon, NMAxe, NerdNOS, and related firmwares.
- Shared mining, hardware, and system time-series tables replacing per-vendor silos.
- NMAxe and NerdNOS collectors alongside updated Bitaxe and Avalon adapters.
- Notification rules migration and upgrade verification tooling.

### Changed

- API and UI rewritten around the unified device model and analytics endpoints.
- README and Umbrel packaging updated for the multi-make fleet story.

### Removed

- Legacy per-make device and pool tables after data migration.

## [1.0.3] - 2026-06-01

### Changed

- Umbrel Docker image digests updated to v1.0.3.

[1.2.0]: https://github.com/dcbert/miner-sentinel/compare/1.1.0...1.2.0
[1.1.0]: https://github.com/dcbert/miner-sentinel/compare/1.0.3...1.1.0
[1.0.3]: https://github.com/dcbert/miner-sentinel/releases/tag/1.0.3

# Changelog

All notable changes to MinerSentinel are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.4.0] - 2027-01-01

Support for the Avalon Nano 3S with the open-source Mujina firmware, with controls, and a fix for error 502 after a restart. If you update from 1.2.1 or older, read the notes of 1.3.0 first.

### Added

- **Avalon Nano 3S with Mujina firmware (ixOS)** — a miner flashed with the open-source Mujina firmware stays an Avalon and keeps its history. When you add or edit an Avalon, a **Firmware** choice appears, and the connection test sets it. The network search finds these miners too. Auto-tune and automatic restart are not available for them (GH-97).
- **Controls for Mujina firmware** — reboot, fan, pause and resume, pool (without a reboot) and the firmware's tuning profiles Quiet, Efficient, Balanced and Max hash. Frequency and voltage are not available (GH-101).

### Fixed

- **502 after the backend restarts** — the page no longer answers 502, or reaches another app, when the backend gets a new address (GH-98).
- **Pool password in Activity** — a pool change no longer stores the pool password in the event. Events from before this version can still contain it (GH-101).
- **Paused Avalon** — a paused miner with Mujina firmware no longer gives a hashrate stagnation alert (GH-101).

## [1.3.0] - 2026-12-30

New design of every page, users with roles, block found alerts, a guided auto-tune, and analytics that show which miner loses hashrate and why. Read "Default password", "Users without the admin role" and "PostgreSQL port" under Changed before you update.

### Added

- **Setup guide** — an install with no miner opens a short guide: find miners, connect the pool, set an alert channel. It can be opened again from Settings, and the first poll starts by itself when a miner is added (GH-63).
- **Test connection** — Add Device checks the miner first, says which model it found or why it failed, and asks before it saves a miner that does not answer (GH-62).
- **Block found alert** — a critical alert and an in-app banner when a block is found, and an optional near-miss alert at a chosen percent of the network difficulty. To compare, the data service reads the network difficulty from mempool.space when a best share rises (GH-65).
- **Uptime and weekly summary** — uptime for 24 hours, 7 days and 30 days on each device page, and an optional weekly message with hashrate, uptime, best share and energy cost (GH-72).
- **Copy diagnostics** — an entry in the "⋯" menu of a miner page copies the raw miner reply, versions and collector errors for bug reports, with private values removed on the server (GH-67).
- **App version and release notes** — the version is shown in the sidebar and in Settings → About, and the release notes show once after an update (GH-66).
- **Safe tuning and auto-tune** — frequency and voltage come from the miner's own options. A guided auto-tune looks for the best setting within your limits, and restores your settings when it is stopped or fails. Manual changes that would disturb a run are refused (GH-88).
- **Firmware update check** — the device page shows the installed firmware and whether a newer release exists (Bitaxe and NerdQAxe from GitHub, Avalon shows the installed version only). Mining shows an **Update** marker and Overview a line with the number of updates. The check runs at most every 12 hours and can be turned off in Settings → Data & costs. New endpoint `GET /api/firmware/`.
- **Users** — Settings → Users adds and removes users with the role Admin or User. A User can see all miners and results, but only an admin can control miners, change settings and manage users. Settings → Users also changes roles, and resets a password with a temporary one that is shown once. Everybody can change their own username and password (GH-92).
- **Password recovery without e-mail** — "Forgot your password?" on the login page explains it: another admin resets the password, or `python manage.py reset_password` on the server does (GH-92).
- **Performance tab in Analytics** — shows which miner loses hashrate, how much, since when, and whether it was offline or slow. It compares a miner before and after a change of frequency, voltage, fan, work mode or firmware, lists the results at each setting, and compares the miners with the pool (GH-93).
- **Measured energy** — Energy & cost shows the kWh and the cost of the selected range and of the period before. An optional second electricity price covers a part of the day (GH-93).
- **All miners in one request** — new endpoint `GET /api/miners/summary/`, and `until` for the Activity journal.

### Changed

- **Default password** — a login that still uses the public default password must choose a new one (at least 12 characters) after this update. Nothing else works until then, also in browsers that are already open, such as a wall screen. Umbrel installs with the password that Umbrel generated are not affected (GH-92).
- **Users without the admin role** — can no longer control miners or change settings. This can affect accounts that were made in the Django admin before this version; an admin changes the role in Settings → Users (GH-92).
- **Failed commands** — a failed restart is now listed under **Needs attention** like every other failed command, in plain words. The entry closes when the same command works later.
- **PostgreSQL port** — `docker-compose.yml` publishes it on `127.0.0.1` only. To open it to your network again, set `"5432:5432"` (GH-92).
- **First login** — the `DEFAULT_*` settings are used only when the database has no user. `/admin/` is for admins only (GH-92).
- **New design of every page** — Overview starts with how many miners are online and what needs attention. Mining shows the miners first, in a table or as cards. The miner page has four key numbers and three tabs. Pool, Energy & cost, Luck and Compare lead with the answer. Activity is a timeline by day. Settings are plain rows in seven tabs with links and a save bar (GH-73, GH-79, GH-82, GH-83).
- **Charts** — cover the whole selected range, leave missing data empty, and show the expected hashrate and your temperature limit on the miner page (GH-73).
- **Current totals** — hashrate, power, efficiency and energy cost count only miners that answer. Before, the last value of an offline miner was still counted (GH-68).
- **Activity** — device controls are no longer highlights. Entries about users are visible to admins only.
- **Design** — status colours are separate from the brand colour, alerts are sorted by severity, offline and disabled miners look different from live ones, and all charts share one style with a 24 hour default range (GH-73, GH-74, GH-75, GH-76, GH-81).
- **Long ranges** — charts over 48 hours show averages with a lowest-to-highest band, and break the line where data is missing (GH-71).
- **One definition per metric** — best share, hashrate and efficiency agree between pages, show their source and explain their formula. Efficiency is J/TH everywhere (GH-68).
- **Collector status** — shows how many devices answered the last poll, and is not "Healthy" when none did. Manual poll runs in the background and shows its result (GH-69).
- **Browser tabs** — each tab names the page and shows offline miners or open alerts, and data reloads when you return to the tab (GH-70).
- **Umbrel port** — the Umbrel files in this repository now use port 3082, like the app store package (GH-66).
- **API** — values without data are `null` instead of 0 in the analytics endpoints, and `POST /api/settings/collector/poll/` answers 202 at once (GH-61, GH-69).

### Removed

- **Pool shares chart** — the chart of pool shares over time is gone. The values are on the Pool page under **Show samples**.

### Fixed

- **Solo odds** — use only live network data and show when it was fetched, instead of fixed guesses (GH-64).
- **Missing values** — show "—" or "No data yet" instead of 0, with no rating or colour (GH-61).
- **Pool and collector alerts** — are saved also when the error text is long, and close when the problem ends (GH-89).
- **Preset time ranges** — 24h and the other presets now move forward with each reload (GH-70).
- **Connection errors** — are one plain sentence instead of a Python error (GH-62).
- **Pool match** — miners on a custom CKPool or Public Pool server are no longer marked "Different" (GH-90).
- **Stopped collector** — pages show a warning and the age of the values, and no longer look healthy when no new data arrives (GH-69).
- **Failed refresh** — keeps the last values on the page. Settings shows an error with Retry instead of an empty list or default values.
- **Share totals** — stay right after a miner restarts (GH-68).
- **Profit** — no profit or loss is shown when the energy currency is not USD, because revenue is in USD.
- **Device controls** — frequency and voltage start with the current values of the miner.
- **Renamed or removed first user** — no longer comes back after a restart (GH-92).
- **Umbrel compose file** — points to the right database host (GH-92).
- **HTTPS proxy or tunnel** — saving works when the proxy passes the original `Host` header (GH-92).

### Security

- New passwords need 12 to 128 characters; common passwords and the public default are refused (GH-92).
- After 5 wrong passwords the next try must wait, up to 15 minutes. A browser that logged in before has its own count (GH-92).
- Login accepts JSON only and refuses requests from other web sites. New usernames use the letters a to z, digits and `@ . + - _` (GH-92).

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

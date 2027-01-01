<p align="center">
  <img src="docs/images/logo.svg" alt="MinerSentinel Logo" width="120" height="120">
</p>

<h1 align="center">MinerSentinel</h1>

<p align="center">
  <strong>Self-hosted Bitcoin home-mining monitor for multi-make ASIC fleets</strong>
</p>

![MinerSentinel Overview](docs/images/overview-dashboard.png)

[![Version](https://img.shields.io/badge/version-1.3.0-blue.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Docker](https://img.shields.io/badge/Docker-Ready-blue.svg)](https://www.docker.com/)
[![Umbrel](https://img.shields.io/badge/Umbrel-Compatible-purple.svg)](https://umbrel.com/)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-green.svg)](.github/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-dcbert.github.io-0b7285.svg)](https://dcbert.github.io/miner-sentinel/)

---

MinerSentinel watches the Bitcoin miners on your home network from one dashboard: hashrate, temperature, power, fans and shares for every device, your solo pool's statistics, and alerts when something needs attention. It runs on your own machine (Umbrel or Docker); your data stays there.

**📖 Documentation: [dcbert.github.io/miner-sentinel](https://dcbert.github.io/miner-sentinel/)**

- [Get started](https://dcbert.github.io/miner-sentinel/getting-started/): Umbrel or Docker, then your first miner
- [Supported miners](https://dcbert.github.io/miner-sentinel/miners/): what is collected and which controls work, per make
- [Troubleshooting](https://dcbert.github.io/miner-sentinel/troubleshooting): offline miners, values at 0, how to copy diagnostics

---

## Screenshots

| Overview | Mining | Miner details |
|----------|--------|----------------|
| ![Overview](docs/images/overview-dashboard.png) | ![Mining](docs/images/mining-dashboard.png) | ![Miner](docs/images/device-details.png) |

| Controls | Activity | Analytics |
|----------|----------|-----------|
| ![Controls](docs/images/device-controls.png) | ![Activity](docs/images/activity-page.png) | ![Analytics](docs/images/analytics-dashboard.png) |

| Settings |
|----------|
| ![Settings](docs/images/settings-page.png) |

---

## Features

- **Miners:** Bitaxe and NerdQAxe (AxeOS), NMAxe, NerdNOS, Avalon Nano 3 / 3S / Q, in one registry with the same units (GH/s, °C, W, J/TH).
- **Solo pools:** CKPool, Public Pool, BTC PoW Lab, Parasite, with a check that your miners point to the pool you track.
- **Alerts:** Telegram, Discord, ntfy, Gotify or a webhook; quiet hours, repeat limits, and an Activity journal of every alert.
- **Controls:** reboot, fan, frequency and voltage, pause/resume, pool, Avalon work mode or tuning profile, where the firmware supports it.
- **Analytics:** history over any range, efficiency, energy cost, solo-mining odds.

| Make | Connects over | Details |
|------|---------------|---------|
| Bitaxe / NerdQAxe | HTTP | [docs](https://dcbert.github.io/miner-sentinel/miners/bitaxe) |
| NMAxe / NMAxeGamma | HTTP | [docs](https://dcbert.github.io/miner-sentinel/miners/nmaxe) |
| NerdNOS | HTTP | [docs](https://dcbert.github.io/miner-sentinel/miners/nerdnos) |
| Avalon Nano 3 / 3S / Q | cgminer TCP 4028 | [docs](https://dcbert.github.io/miner-sentinel/miners/avalon) |
| Avalon Nano 3S with Mujina firmware (ixOS) | HTTP 80 | [docs](https://dcbert.github.io/miner-sentinel/miners/avalon#mujina-firmware-ixos) |

---

## Quick start

**Umbrel:** install **MinerSentinel** from the App Store.

**Docker:**

```bash
git clone https://github.com/dcbert/miner-sentinel.git && cd miner-sentinel
cp .env.example .env    # set POSTGRES_PASSWORD, SECRET_KEY, ALLOWED_HOSTS
docker compose up -d --build
```

Open http://localhost:3000. Full steps, default login and settings: [Install with Docker](https://dcbert.github.io/miner-sentinel/getting-started/docker).

---

## Contributing

Development setup, tests and how to add a miner make: [Contributing](https://dcbert.github.io/miner-sentinel/contributing/). The docs live in [`docs/`](docs/) and are built with VitePress; change them in the same pull request as the code.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

---

## License

This project is licensed under the [MIT License](LICENSE).

---

## Acknowledgments

- [Bitaxe](https://github.com/skot/bitaxe) — open-source Bitcoin ASIC miner
- [Canaan Avalon](https://canaan.io/) — Avalon mining devices
- [Shadcn UI](https://ui.shadcn.com/) — UI component patterns
- [Umbrel](https://umbrel.com/) — self-hosting platform

---

## Support

- **Issues:** [GitHub Issues](https://github.com/dcbert/miner-sentinel/issues)
- **Troubleshooting:** [dcbert.github.io/miner-sentinel/troubleshooting](https://dcbert.github.io/miner-sentinel/troubleshooting)

---

## Star History

<a href="https://www.star-history.com/?repos=dcbert%2Fminer-sentinel&type=date&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=dcbert/miner-sentinel&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=dcbert/miner-sentinel&type=date&legend=bottom-right" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=dcbert/miner-sentinel&type=date&legend=bottom-right" />
 </picture>
</a>

*Built with ⚡ for the Bitcoin home mining community*

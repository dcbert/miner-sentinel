# Getting started

MinerSentinel is a self-hosted monitor for home Bitcoin miners. It polls your miners and your solo pool on your local network, stores the history in its own database, and sends alerts when something needs attention. Nothing leaves your network except the alerts you set up, the pool statistics, and the BTC price and network hashrate it reads from public APIs.

![Overview dashboard](../images/overview-dashboard.png)

## Choose how to install

| If you have | Use | Time |
|---|---|---|
| An Umbrel home server | [Install on Umbrel](./umbrel) | a few minutes |
| Any Linux machine with Docker | [Install with Docker](./docker) | about 10 minutes |

Both run the same four parts: a database, the API, the web app, and the data service that talks to your miners.

## What you need

- A machine on the **same local network** as your miners. It must reach:
  - Bitaxe, NerdQAxe, NMAxe and NerdNOS over HTTP (usually port 80);
  - Avalon miners on the cgminer API, TCP port **4028**.
- Optional: the Bitcoin address you mine to on a solo pool, for pool statistics.
- Optional: a Telegram bot, Discord webhook, ntfy topic, Gotify server or webhook URL, for alerts.

Then continue with [First login and first miner](./first-miner).

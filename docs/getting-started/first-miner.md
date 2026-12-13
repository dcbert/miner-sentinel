# First login and first miner

## Log in

Open the web app and sign in ([Umbrel](./umbrel) or [Docker](./docker) login). You land on **Overview**. It stays empty until you add a miner and the first poll has run.

## Add a miner

### Add it by hand

1. Go to **Settings → Devices** and click **Add Device**.
2. Fill in:

| Field | What to enter |
|---|---|
| Make | Bitaxe, Avalon, NMAxe / NMAxeGamma or NerdNOS, see [Supported miners](../miners/). A NerdQAxe is added as **Bitaxe**. |
| Device ID | a short name, unique for that make, for example `bitaxe-001` or `living-room`. It cannot be changed later. |
| Device Name | the name shown in the dashboards |
| IP Address | the miner's address on your network, for example `192.168.1.100` |
| Active | on, to collect data from it |

3. Save. Avalon miners use port 4028 and AxeOS miners port 80; you do not enter a port.

![Settings page](../images/settings-page.png)

### Find it automatically

**Settings → Devices → Discover LAN** lists the AxeOS (Bitaxe, NerdQAxe) and Avalon miners it finds, and you add them with one click.

Which addresses it scans:

- **Subnet field empty:** the /24 network of every miner you already registered (for example `192.168.0.1`–`192.168.0.254`), up to 4 networks.
- **Subnet field filled** (for example `192.168.0.0/24`): only that network. Use this for your first miner, or for miners on a network with no registered miner yet.

Only private (LAN) networks of size /24 or smaller are scanned.

::: info
An NMAxe is found and labelled as a Bitaxe; both use the same API. A NerdNOS is not found: add it by hand.
:::

## See the first data

MinerSentinel reloads its list of miners on a schedule. To see data right away, open **Settings → Data Collector** and click **Trigger Manual Poll**. The miner then appears on **Overview** and **Mining** with its hashrate and hardware values.

If a value stays at 0 or the miner shows as offline, see [Troubleshooting](../troubleshooting).

## Next steps

- [Connect your solo pool](../guide/pools)
- [Set up alerts](../guide/alerts)
- [Learn the dashboards](../guide/dashboards)

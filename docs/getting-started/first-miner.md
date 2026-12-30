# First login and first miner

## Log in

Open the web app and sign in ([Umbrel](./umbrel) or [Docker](./docker) login). On an install with no miner, the **setup guide** opens.

## Setup guide

The guide has three steps:

1. **Find your miners.** Enter the subnet of your miners and click **Scan network**, or add a miner by its IP address. Nothing is scanned before you click.
2. **Connect your pool.** Choose the pool and enter your Bitcoin address and the server URL. You can skip this step.
3. **Set one alert channel.** Telegram, Discord, ntfy, Gotify or a webhook. You can skip this step.

The subnet field is filled in only when you open MinerSentinel with a private IP address, for example `http://192.168.1.20:3080` gives `192.168.1.0/24`. With a name such as `umbrel.local`, enter it yourself: for a miner at `192.168.1.50`, enter `192.168.1.0/24`. MinerSentinel cannot read your network from the server, because it runs in a container with its own network.

The guide does not open by itself again after you close it, or once a miner exists. To open it again, go to **Settings** and click **Setup guide**.

## See the first data

The first poll starts by itself when you add a miner. The last step of the guide shows each miner as **Waiting for data** until its first reply. The miner then appears on **Overview** and **Mining** with its hashrate and hardware values. An open dashboard page refreshes every few minutes.

If a value stays at 0 or the miner shows as offline, see [Troubleshooting](../troubleshooting).

## Add more miners later

### Add it by hand

1. Go to **Settings → Miners** and click **Add miner**.
2. Fill in:

| Field | What to enter |
|---|---|
| Make | Bitaxe, Avalon, NMAxe / NMAxeGamma or NerdNOS, see [Supported miners](../miners/). A NerdQAxe is added as **Bitaxe**. |
| Miner ID (under Advanced) | a short name, unique for that make, for example `bitaxe-001` or `living-room`. It cannot be changed later. |
| Name | the name shown in the dashboards |
| IP address | the miner's address on your network, for example `192.168.1.100` |
| Active | on, to collect data from it |

3. Optional: click **Test connection**. It shows the model it found, or why the miner did not answer.
4. Save. Avalon miners use port 4028 (80 with Mujina firmware) and AxeOS miners port 80; you do not enter a port.

Saving also runs the test. When the miner does not answer, nothing is saved yet: read the reason, then fix the address or click **Add anyway**. A device saved this way shows as offline until it answers. The same happens with **Save anyway** when you change the address of a device.

The test needs a private (LAN) IPv4 address. Loopback and link-local addresses are refused, and redirects are not followed.

![Settings page](../images/settings-page.png)

### Find it automatically

**Settings → Miners → Discover LAN** lists the AxeOS (Bitaxe, NerdQAxe) and Avalon miners it finds, and you add them with one click.

Which addresses it scans:

- **Subnet field empty:** the /24 network of every miner you already registered (for example `192.168.0.1`–`192.168.0.254`), up to 4 networks.
- **Subnet field filled** (for example `192.168.0.0/24`): only that network. Use this for your first miner, or for miners on a network with no registered miner yet.

Only private (LAN) networks of size /24 or smaller are scanned.

::: info
An NMAxe is found and labelled as a Bitaxe; both use the same API. A NerdNOS is not found: add it by hand.
:::

## Next steps

- [Connect your solo pool](../guide/pools)
- [Set up alerts](../guide/alerts)
- [Learn the dashboards](../guide/dashboards)

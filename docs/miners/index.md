# Supported miners

MinerSentinel collects data from four makes. Choose the make when you add a device.

| Make in MinerSentinel | Miners | How it connects | Discover LAN | Controls |
|---|---|---|---|---|
| [Bitaxe](./bitaxe) | Bitaxe, NerdQAxe and other AxeOS forks | HTTP, port 80 | yes | reboot, fan, frequency, voltage, pause/resume, pool |
| [NMAxe](./nmaxe) | NMAxe, NMAxeGamma | HTTP, port 80 | no, add by hand | reboot, fan, frequency, voltage, pool |
| [NerdNOS](./nerdnos) | NerdNOS (Metal Edition) | HTTP, port 80 | no, add by hand | none |
| [Avalon](./avalon) | Avalon Nano 3, Nano 3S, Q | cgminer API, TCP port 4028 | yes | reboot, fan, work mode |
| [Avalon, Mujina firmware](./avalon#mujina-firmware-ixos) | Avalon Nano 3S | HTTP, port 80 | yes | reboot, fan, pause/resume, pool, tuning profile |

The database also accepts Antminer, Whatsminer, Braiins, Goldshell and IceRiver (through the API or the Django admin), but **no data is collected from them yet**, and Settings does not offer them.

## What is collected

For every make: hashrate, shares, best difficulty, uptime, pool, temperature, power, efficiency (J/TH), fan, voltage and frequency, when the miner reports them. The miner pages list exactly which fields come from where.

## Alerts per make

| Alert | Bitaxe | NMAxe | NerdNOS | Avalon |
|---|---|---|---|---|
| Miner offline / back online | yes | yes | yes | yes |
| Hashrate stagnation | yes | yes | yes | yes |
| Auto-restart on stagnation | yes | yes | no | yes |
| New best difficulty | yes | yes | yes | yes |
| High temperature | yes | yes | yes | yes |
| Fan not spinning | yes | yes | only if the firmware reports a fan speed | yes |
| Hashrate below expected | yes | no | no | no |

An Avalon with [Mujina firmware](./avalon#mujina-firmware-ixos) differs in two alerts: no auto-restart, but "hashrate below expected" works.

See [Alerts](../guide/alerts) for thresholds.

## Your miner is not listed, or values are missing

[Copy the diagnostics of the miner](../troubleshooting#capture-the-raw-output-of-a-miner) and open an issue. New makes are added the way described in [Adding a miner make](../contributing/adding-a-miner).

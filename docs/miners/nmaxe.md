# NMAxe

Make: **NMAxe** (shown as "NMAxe / NMAxeGamma" in Add Device). NMAxe and NMAxeGamma run a fork of AxeOS with a different reply layout, so they have their own make.

## Connection

- HTTP on port 80, `GET http://<ip>/api/system/info`.
- **Add it by hand.** Discover LAN finds it but labels it as a Bitaxe, and the Bitaxe make cannot read its values.

## Collected

| Value | NMAxe field | Stored as |
|---|---|---|
| Hashrate | `miner.hashRate` | GH/s |
| Best difficulty, session best | `miner.bestDiffEver`, `miner.bestDiffSession` | number |
| Shares | `miner.sAccepted`, `miner.sRejected` | count |
| Blocks found | `miner.blkhits` | count |
| Uptime | `miner.uptimeSeconds` | seconds |
| Pool | `stratum.url`, `stratum.user` | text |
| Temperature (ASIC), board temperature | `temps.asic`, `temps.vcore` | °C |
| Power | `power.power` | W |
| Voltage | `asic.vcoreReal` (else the requested value) | V |
| Frequency | `asic.freqReq` | MHz (requested, not measured) |
| Fan | `fans[0].rpm`, `fans[0].speed` | RPM, % |
| System | `identity.hostName`, `fwVersion`, `hwModel`, `ssid`, `rssi` | text |

No MAC address and no expected hashrate, so the "below expected" alert does not apply.

## Controls

Reboot, fan, frequency, voltage and pool, through the same calls as [Bitaxe](./bitaxe#controls), including the limit check: frequency and voltage need the miner to answer `/api/system/asic`, otherwise they are refused. Auto-tune is not offered. Pause/resume and work mode are not available.

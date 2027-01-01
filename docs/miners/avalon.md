# Avalon (Nano 3, Nano 3S, Q)

Make: **Avalon**. Covers Canaan's home miners that speak the cgminer API: Avalon Nano 3, Nano 3S and Q. A Nano 3S with the open-source [Mujina firmware](#mujina-firmware-ixos) is supported too.

## Connection

- cgminer API on **TCP port 4028**. Each poll sends `version`, `summary`, `estats` and `pools`.
- Discover LAN finds it (it answers `version` on port 4028).
- Canaan documents the API per model: [Nano 3S](https://www.canaan.io/resource/api/avalon-nano-3s), [Q](https://www.canaan.io/resource/api/avalon-q-commands).

## Collected

| Value | Source | Stored as |
|---|---|---|
| Hashrate | `summary` → `MHS 5s` | GH/s |
| Shares, blocks found, uptime | `summary` → `Accepted`, `Rejected`, `Found Blocks`, `Elapsed` | count, seconds |
| Best difficulty | `summary` → `Best Share` | number |
| Pool | first entry of `pools` | text |
| Temperature | `estats` → `OTemp`, else `TAvg` | °C |
| Power | `estats` → `MPO`, else the last value of `PS[...]` | W |
| Fan | `estats` → `Fan1` | RPM |
| Frequency | `estats` → `Freq` | MHz |
| Voltage | `estats` → first value of `PVT_V0` ÷ 100 | V |
| System | `version` → `MAC`, `CGMiner`, `DNA`, `MODEL` | text |

## Avalon Q

The Q sends its hardware values under different names (`MM ID0:Summary` and `HBinfo`). MinerSentinel reads them since version 1.2.1 and uses the hash-board outlet temperature (`HBOTemp`). Version 1.2.0 and older show **0** for temperature, power, fan, frequency and voltage, so update if you see that.

## Mujina firmware (ixOS)

[Mujina](https://github.com/256foundation/mujina) is open-source miner firmware. [ixOS](https://github.com/IxTechCrypto/mujina) and other builds of it run on the Avalon **Nano 3S**. It has no cgminer API, so MinerSentinel reads its web API on **HTTP port 80**.

**Add it:** choose the make **Avalon**. The **Firmware** field is set by the connection test, so you do not have to know which one is installed. **Discover LAN** finds the miner too.

**You flashed a miner that is already in MinerSentinel?** Do not delete it. Open **Settings → Miners**, edit the miner, press **Test connection** and save. It keeps its ID and history.

| Value | Source | Stored as |
|---|---|---|
| Hashrate | `/nano3s-detail` → `ghsspd` (measured) | GH/s |
| Expected hashrate | `/nano3s-detail` → `ghsmm` (calculated from the clocks) | GH/s |
| Shares, uptime | `/api/v0/miner` → `sources`, `uptime_secs` | count, seconds |
| Best difficulty | `/nano3s-detail` → `best_share_diff`, starts again when the miner restarts | number |
| Pool | `/api/v0/pools`, the connected pool with the highest weight | text |
| Temperature | `/api/v0/miner` → `outlet`, else `asic` | °C |
| Power, voltage | `/api/v0/miner` → `input` power, `core` voltage | W, V |
| Fan | `/api/v0/miner` → first fan | RPM, % |
| Frequency | `/nano3s-detail` → average of `pll_freq_commanded` (the value that was set, not measured) | MHz |
| System | `/api/v0/system` → firmware name and version, model | text |

- Reboot, fan, pause/resume, pool and tuning profile work from MinerSentinel, see [Controls with Mujina firmware](#controls-with-mujina-firmware). Automatic restart on stagnation is not available.
- Blocks found are not reported by this firmware. The block alert still works from the best share.
- The Mujina API can still change. If values disappear after a firmware update, [copy the diagnostics](../troubleshooting#capture-the-raw-output-of-a-miner) and open an issue.
- Written from the source code of ixOS v5.3.0 and v6.0.0.
- Tested on a Nano 3S with v5.3.0: reading, fan, pause and resume. Reboot, pool and a change of the tuning profile are not tested on a real miner yet.

## Controls

### Original firmware

Sent as `ascset` commands on port 4028.

| Control | What it does |
|---|---|
| Reboot | `ascset 0,reboot,0` |
| Fan | `ascset 0,fan-spd,N`: 15–100 %, or auto |
| Work mode | `ascset 0,workmode,set,N`: 0 = Low, 1 = Mid, 2 = High |
| Auto-tune | compares the three work modes and applies the best one. See [Device controls](../guide/controls#auto-tune) |

Frequency, voltage, pause/resume and pool changes are not offered: they are not reliable on home Avalon miners. The Advisor offers one-click Low / Mid / High for online Avalons.

### Controls with Mujina firmware

Sent to the web API on port 80.

| Control | What it does |
|---|---|
| Reboot | `POST /api/v0/reboot` |
| Fan | `PATCH /api/v0/boards/<board>/fan`: 15–100 %, or auto |
| Pause / resume | `PATCH /api/v0/boards/<board>/pause` |
| Pool | `PATCH /api/v0/pool`: changes the first pool at once, without a reboot |
| Tuning profile | `PATCH /api/v0/boards/<board>/tuner`: Quiet, Efficient, Balanced or Max hash |

- **Fan.** A fixed speed below 50 % is refused while the firmware's tuner is off, because then nothing raises the fan when the chips get hot. With the tuner on, the firmware goes to 100 % at the temperature cap of the profile.
- **Fan on v5.3.0.** This version does not report whether the fan is automatic or fixed, so the mode is shown as not reported. v6 reports it. On v5.3.0 a fixed speed is lost after a reboot (read in the source code, not tested).
- **Pause** is not kept after a reboot. The miner reports a change up to 15 seconds late.
- **Pool.** Other pools and the weights stay as they are. The Pool row shows the pool in use, which can be another one than the first. Only `stratum+tcp://` addresses work. If you set a new pool and leave the password empty, the old password is not used again.
- **Tuning profile.** The profiles belong to the firmware's own tuner. Choosing one restarts its search and clears the offsets it found for each chip.
- **A control can take some seconds.** The firmware drops a command that follows another too quickly, so MinerSentinel waits about 8 seconds between commands, and 10 after Resume. Pool changes do not wait.
- **API token.** If the miner has an API token set, controls are refused: MinerSentinel cannot send one.
- Frequency, voltage and MinerSentinel's auto-tune are not offered. The firmware has its own tuner.

## Known limits

- **Nano 3 power.** The Nano 3 (not 3S) lays out its power values differently; MinerSentinel prefers `MPO`, which matches the real draw (about 60 / 80 / 100 W for Low / Mid / High).
- Only the first hashboard module is read.
- Auto-restart on stagnation always uses port 4028, so it is not available with Mujina firmware.

# Avalon (Nano 3, Nano 3S, Q)

Make: **Avalon**. Covers Canaan's home miners that speak the cgminer API: Avalon Nano 3, Nano 3S and Q.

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

::: warning Hardware values on the Q
The Q sends its hardware values under different names (`MM ID0:Summary` and `HBinfo`). Up to version 1.2.0, MinerSentinel shows **0** for its temperature, power, fan, frequency and voltage; hashrate, shares and pool are correct. A 0 RPM fan can also raise a "Fan not spinning" alert.

The fix ([#36](https://github.com/dcbert/miner-sentinel/pull/36)) reads the Q's values and uses the hash-board outlet temperature (`HBOTemp`). It is not released yet; this note changes when the fix ships.
:::

## Controls

Sent as `ascset` commands on port 4028.

| Control | What it does |
|---|---|
| Reboot | `ascset 0,reboot,0` |
| Fan | `ascset 0,fan-spd,N`: 15–100 %, or auto |
| Work mode | `ascset 0,workmode,set,N`: 0 = Low, 1 = Mid, 2 = High |
| Auto-tune | compares the three work modes and applies the best one. See [Device controls](../guide/controls#auto-tune) |

Frequency, voltage, pause/resume and pool changes are not offered: they are not reliable on home Avalon miners. The Advisor offers one-click Low / Mid / High for online Avalons.

## Known limits

- **Nano 3 power.** The Nano 3 (not 3S) lays out its power values differently; MinerSentinel prefers `MPO`, which matches the real draw (about 60 / 80 / 100 W for Low / Mid / High).
- Only the first hashboard module is read.
- Auto-restart on stagnation always uses port 4028.

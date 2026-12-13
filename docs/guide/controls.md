# Device controls

Open a device and choose the **Controls** tab. Only the actions your miner supports are shown.

![Device controls](../images/device-controls.png)

| Control | Bitaxe / NerdQAxe | NMAxe | NerdNOS | Avalon |
|---|---|---|---|---|
| Reboot | yes | yes | no | yes |
| Fan (auto or fixed %) | 0–100 % | 0–100 % | no | 15–100 % |
| Frequency | yes | yes | no | no |
| Voltage | yes | yes | no | no |
| Pause / resume | yes | no | no | no |
| Pool | yes (reboots) | yes (reboots) | no | no |
| Work mode (Low / Mid / High) | no | no | no | yes |

- Controls work only while the miner is **online** (seen in the last 10 minutes). Otherwise the app refuses with "Device appears offline".
- Reboot, pool changes and work mode ask for confirmation. Frequency and voltage also ask before they are applied.
- Frequency and voltage presets are suggestions; the app does not enforce limits. Stay within what your board and power supply support.
- Every control, successful or not, is logged in [Activity](./activity).

Details per make: [Bitaxe](../miners/bitaxe#controls), [NMAxe](../miners/nmaxe#controls), [Avalon](../miners/avalon#controls).

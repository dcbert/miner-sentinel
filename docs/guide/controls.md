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
| [Auto-tune](#auto-tune) | yes | no | no | yes (work mode only) |

- Controls work only while the miner is **online** (seen in the last 10 minutes). Otherwise the app refuses with "Device appears offline".
- Reboot, pool changes and work mode ask for confirmation. Frequency and voltage also ask before they are applied.
- Frequency and voltage lists come from the miner itself (`GET /api/system/asic`). The lists are a hard cap: the data service refuses any value outside the lowest and highest option, and also outside the absolute limits when the firmware reports them. If the limits cannot be read, nothing is sent.
- Every control, successful or not, is logged in [Activity](./activity).

Details per make: [Bitaxe](../miners/bitaxe#controls), [NMAxe](../miners/nmaxe#controls), [Avalon](../miners/avalon#controls).

## Stock values and Back to stock

The Frequency card shows "Stock: X MHz / Y mV", the defaults the firmware reports. **Back to stock** sets both values in one confirmed action (frequency first, then voltage).

## Auto-tune

::: warning Tuning can shorten the life of your hardware
Higher frequency and voltage give more hashrate, but also more heat and wear. Auto-tune stays inside the limits you set and inside the miner's own option lists, but it cannot make a weak cooler, power supply or board safe. You use it at your own risk. Start with the default limits and watch the first run.
:::

Auto-tune measures your miner instead of guessing. It runs in the data service, so you can close the browser.

1. Open **Controls** and find the **Auto-tune** card.
2. Choose a goal: **Most hashrate** or **Best J/TH**.
3. Set the limits: max chip temperature (default 65 °C), max VR temperature (default 80 °C) and max power (default: the miner's own maximum). Set the settle and sample time per step (default 5 minutes each).
4. Confirm. The run starts.

For each step the tuner:

- applies the frequency and voltage pair and reads the values back. If the miner did not take them in time, it restarts the miner and waits until it answers;
- waits for the miner to settle, then samples hashrate, power, temperatures and share errors;
- checks the limits at every reading, not only at the end. A chip or VR temperature at or above its limit, or power above its limit, stops the run at once;
- stops when the hashrate is far below the expected value (frequency x small cores x ASIC count), or when the miner does not answer. Two failed reads in a row stop the run and restore your settings.

Steps use only values from the miner's own lists, from stock upward. Frequency rises one option at a time and the voltage rises with it, from the stock voltage toward the highest option. Avalon miners compare the work modes Low, Mid and High.

At the end a table shows every step. The best step for your goal is applied. **Revert to my settings** puts back what you had before the run.

Your settings from before the run are saved first. They are restored when you cancel, when an error stops the run, and after a restart of the data service in the middle of a run. Only one run per miner can be active. Every step and the result are written to [Activity](./activity).

| Run state | Meaning |
|---|---|
| Running | Steps in progress |
| Finished | The best step is applied |
| Stopped, nothing safe found | Even the first step broke a limit; your settings were restored |
| Cancelled / Failed / Interrupted | Your settings were restored (check the message if it says they could not be) |
| Reverted | You went back to your settings |

API: `GET` or `POST /api/devices/{make}/{device_id}/tune/`, `POST .../tune/cancel/`, `POST .../tune/revert/`, and `GET .../limits/`.

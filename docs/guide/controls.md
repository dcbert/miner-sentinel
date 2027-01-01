# Device controls

Open a miner and choose the **Controls** tab. Only the actions your miner supports are shown.

The tab is one list in two groups: **Performance** (fan, frequency, core voltage, work mode or tuning profile, mining, auto-tune) and **Restart and pool**. Each row shows the current value on the left and the control on the right. **Apply** and **Cancel** appear only after you change a value. A value that the miner does not report is shown as not reported.

The **Mining** row offers **Pause** while the miner hashes and **Resume** when it does not. If there is no hashrate reading, the state is shown as unknown.

![Device controls](../images/device-controls.png)

| Control | Bitaxe / NerdQAxe | NMAxe | NerdNOS | Avalon | Avalon, Mujina |
|---|---|---|---|---|---|
| Reboot | yes | yes | no | yes | yes |
| Fan (auto or fixed %) | 0–100 % | 0–100 % | no | 15–100 % | 15–100 % |
| Frequency | yes | yes | no | no | no |
| Voltage | yes | yes | no | no | no |
| Pause / resume | yes | no | no | no | yes |
| Pool | yes (reboots) | yes (reboots) | no | no | yes (no reboot) |
| Work mode (Low / Mid / High) | no | no | no | yes | no |
| Tuning profile (Quiet / Efficient / Balanced / Max hash) | no | no | no | no | yes |
| [Auto-tune](#auto-tune) | yes | no | no | yes (work mode only) | no |

- Controls work only while the miner is **online** (seen in the last 10 minutes). Otherwise the app refuses with "Device appears offline".
- While the data collector does not answer, a message is shown on top and all controls are off.
- Reboot, pool changes, work mode and tuning profile ask for confirmation. Frequency and voltage also ask before they are applied.
- Frequency and voltage lists come from the miner itself (`GET /api/system/asic`). The lists are a hard cap: the data service refuses any value outside the lowest and highest option, and also outside the absolute limits when the firmware reports them. If the limits cannot be read, nothing is sent.
- Every control, successful or not, is logged in [Activity](./activity).

Details per make: [Bitaxe](../miners/bitaxe#controls), [NMAxe](../miners/nmaxe#controls), [Avalon](../miners/avalon#controls), [Avalon with Mujina firmware](../miners/avalon#controls-with-mujina-firmware).

## Stock values and Back to stock

The Frequency row shows "Stock: X MHz / Y mV", the defaults the firmware reports. **Back to stock** sets both values in one confirmed action (frequency first, then voltage).

## Auto-tune

::: warning Tuning can shorten the life of your hardware
Higher frequency and voltage give more hashrate, but also more heat and wear. Auto-tune stays inside the limits you set and inside the miner's own option lists, but it cannot make a weak cooler, power supply or board safe. You use it at your own risk. Start with the default limits and watch the first run.
:::

Auto-tune measures your miner instead of guessing. It runs in the data service, so you can close the browser.

1. Open **Controls** and choose **Set up…** in the **Auto-tune** row.
2. Choose a goal: **Most hashrate** or **Best J/TH**.
3. Set the limits: max chip temperature (default 65 °C), max VR temperature (default 80 °C) and max power (default: the miner's own maximum). Under **Advanced** you can set the settle and sample time per step (default 5 minutes each).
4. Choose **Start auto-tune** and confirm. The run starts.

While it runs, the row shows the elapsed time, a table of the steps and **Cancel and restore**. Frequency, voltage, work mode, pool and reboot are locked until the run ends.

For each step the tuner:

- applies the frequency and voltage pair and reads the values back. If the miner did not take them in time, it restarts the miner and waits until it answers;
- waits for the miner to settle, then samples hashrate, power, temperatures and share errors;
- checks the limits at every reading, not only at the end. A chip or VR temperature at or above its limit, or power above its limit, stops the run at once;
- stops when the hashrate is far below the expected value (frequency x small cores x ASIC count), or when the miner does not answer. Two failed reads in a row stop the run and restore your settings. A reading without a valid chip temperature counts as failed. When you set a power limit and the miner reports no power twice in a row, the step stops. When a step raises a setting, temperatures are also read while the miner takes it or restarts; the run stops if a temperature is over its limit and not falling. A miner that does not answer during a restart is waited for.

Steps use only values from the miner's own lists, from stock upward. Frequency rises one option at a time and the voltage rises with it, from the stock voltage toward the highest option. Avalon miners compare the work modes Low, Mid and High.

At the end the row shows the result and **Show steps** opens the table of every step. The best step for your goal is applied. **Revert to my settings** puts back what you had before the run. It is also offered when a run ended and the settings could not be restored.

Your settings from before the run are saved first. They are restored when you cancel, when an error stops the run, and after a restart of the data service in the middle of a run. If the miner does not answer at that moment, MinerSentinel tries again every minute for about five minutes. Only one run per miner can be active. While it is active, manual frequency, voltage, work mode, reboot and pool changes are refused, also while **Revert** or the recovery after a restart is working, and the automatic restart on stagnation does not reboot the miner. If a run could not restore your settings and the miner still has a value from that run, the next run keeps your saved settings. When you set frequency, voltage or work mode yourself, what the miner has then counts as yours. Every step and the result are written to [Activity](./activity).

| Run state | Meaning |
|---|---|
| Running | Steps in progress |
| Finished | The best step is applied |
| Stopped for safety | Even the first step broke a limit, or a temperature reached its limit while the miner was taking a new setting; your settings were restored |
| Cancelled / Failed / Interrupted | Your settings were restored (check the message if it says they could not be) |
| Reverted | You went back to your settings |

API: `GET` or `POST /api/devices/{make}/{device_id}/tune/`, `POST .../tune/cancel/`, `POST .../tune/revert/`, and `GET .../limits/`.

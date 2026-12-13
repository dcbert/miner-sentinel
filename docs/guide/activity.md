# Activity and Advisor

## Activity

![Activity page](../images/activity-page.png)

Every alert MinerSentinel fires is written to **Activity**, whether or not a chat channel is set up. Filters:

| Filter | Shows |
|---|---|
| **Needs attention** | open warning and critical issues |
| **Highlights** | new best difficulty, recoveries, control actions |
| **All** | the full history |

For an open problem, click **Done** to acknowledge it or **Snooze 1h**. A new best difficulty is always a highlight, never a problem.

Every device control (reboot, fan, work mode, ...) is logged here too, with its result.

## Advisor

On **Mining**, the Advisor lists the next actions worth taking, for example raising an Avalon's work mode or opening a device that is hot or offline. Its buttons use the same actions as the [device controls](./controls), and ask for confirmation before a restart or a work-mode change. **Fan 100%** is applied at once, without asking.

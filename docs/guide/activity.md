# Activity and Advisor

## Activity

![Activity page](../images/activity-page.png)

Every alert MinerSentinel fires is written to **Activity**, whether or not a chat channel is set up. The page is a timeline grouped by day. Each row has a status dot, one sentence, the miner (a link to its page) and the time. **Details** shows extra facts, such as the error text. Changes to users and accounts are written there too; only admins see them.

| Filter | Shows | Time range |
|---|---|---|
| **Needs attention** | open warning and critical issues, the worst first within a day | all open issues, from any date |
| **Highlights** | new best difficulty, near miss, block found, recoveries | the range at the top of the page |
| **All** | everything, also device controls, auto-tune and user changes | the range at the top of the page |

You can also filter by miner. The filter and the miner are kept in the address bar. **Load more** shows older rows, up to 200; with a custom range you can reach older ones.

For an open problem, click **Done** to acknowledge it or **Snooze 1h**. A closed problem has a hollow dot.

A command that failed, such as a restart or a new fan speed, is listed here too. It closes when the same command works later, or when you close it.

Open alerts of a disabled device do not count and are not in **Needs attention**. They stay under **All**.

Every device control (reboot, fan, work mode, ...) is logged under **All**, with its result and who did it.

## Advisor

On **Mining**, the Advisor lists the next actions worth taking, for example raising an Avalon's work mode or opening a device that is hot or offline. Its buttons use the same actions as the [device controls](./controls), and ask for confirmation before a restart or a work-mode change. **Fan 100%** is applied at once, without asking.

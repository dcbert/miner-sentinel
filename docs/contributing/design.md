# Design rules

These rules keep the interface the same from page to page. The tokens are in `frontend/src/index.css` and `frontend/tailwind.config.js`.

## Colour

Status colours are never brand colours. Brand amber is never a status.

| Meaning | Token | Use |
|---|---|---|
| Online, ok | `status-online` | Dot, tint |
| Warning | `status-warning` | Dot, tint |
| Critical, offline | `status-critical` | Dot, tint |
| Stale | `status-stale` | Dot, tint |
| Disabled, unknown | `status-unknown` | Dot, tint |

- Each token has a `-fg` pair for text on a card, for example `text-status-critical-fg`. The pair reaches 4.5:1 in the light and the dark theme.
- Always show a dot or icon and a word. Colour alone is not enough.
- Use only `status-*` tokens in pages. Do not write `text-green-500`, `bg-red-500/10` and similar classes for status.
- Use `<StatusBadge status="ok|warning|critical|stale|disabled">` for status. Use `<Badge variant="neutral">` for neutral facts such as a count or a setting.
- Do not tint cards with a gradient. A card is plain.
- Never put an opacity on text (`text-muted-foreground/70`, `opacity-80`). Use `text-muted-foreground`.
- Temperature: `temperatureClass(value, limit)` from `lib/temperature.js`, with the user's alert limit. Critical from the limit, warning from 10 °C below it, plain text when normal. Do not write other limits.

## Brand amber

Amber (`primary`) is allowed only for:

1. the logo,
2. the thin line of the active navigation item,
3. one primary button per view,
4. the hashrate series in charts.

## Destructive red

Use `destructive` only for delete, reboot and loss. Button text on it reaches 4.5:1. For red text on a card use `text-status-critical-fg`, not `text-destructive`.

## One thing first

- Each page answers one question. Its answer comes first and is the largest text.
- Show each value once per page.
- Group content in panels (`layout/Panel`): one panel for one chart, table, list or group of settings, with rows divided by thin lines. Never put a panel in a panel.
- Use the width: content is centred with a maximum width, and panels stand side by side from 1280 px. No narrow column on the left of a wide screen.
- Icons only in the navigation, on actions and for alerts. No icon in front of a heading or a number.
- Pills only for status and for the make of a miner.
- Buttons are `outline` or `ghost`. One amber button per view, and only for the main action.

## Type and spacing

- Type sizes: 32 px page status, 20 px key number, 16 px heading, 14 px all content, 12 px only for chart axes, table headers and times. 24 px for a page title. Weights 400, 500 and 600. No `text-[..]`.
- Mono only for addresses, IDs, MAC and versions. Numbers use `tabular-metrics`.
- Sentence case everywhere: "Best share". Say "miner", not "device" or "worker", in new text.
- Spacing on a 4 px grid. Card padding 16 px on a phone and 24 px on a desktop. Grid gap 16 px. Section gap 24 px.
- Radius `lg` for cards and `md` for controls.
- Touch targets are 44 px high on a phone.

## Shared components

Use one component for each job. Do not add a second one.

| Job | Component |
|---|---|
| List of miners | `miners/MinerTable` |
| Key numbers | `metrics/StatLine` |
| Setting or action with a control | `layout/SettingRow` |
| Collector down or late | `feedback/CollectorBanner` |
| Loading failed | `feedback/ErrorState` with Retry |
| Status, make | `status/StatusBadge`, `devices/MakeBadge` |
| One choice out of a few (filter, view) | `ui/segmented`, with a filled selected option |

## Tables

Numbers are right-aligned with `tabular-metrics`, text is left-aligned. Sort on a header click when there are more than a few rows.

## Loading and errors

- Before the first answer show a skeleton, never 0 or "empty".
- After a failed first request show an error with Retry. After a failed refresh keep the old values and their time.
- The time on a page is the time of the newest reading, not of the page load.

## Address bar

Tabs, filters and sorting are in the URL, so that refresh and Back keep them.

## Numbers

Format every number with `frontend/src/lib/formatters.js`. Do not format in a page.

- Hashrate: three significant digits, unit chosen by size.
- Power: "1.87 kW" or "17.7 W".
- Temperature: "54 °C".
- Percent: one decimal. Money: two decimals. Missing value: "—".
- Dates: the locale format, and relative time below 24 hours.

## Alerts

Sort alerts with the most severe first, then the newest. Each row shows a severity dot and the device name as a link to the device page.

## Charts

- Use `MetricChart` (`frontend/src/components/charts/`) for every chart. Do not use Recharts directly in a page. Use `ChartFrame` for the card around it: title, optional `value`, loading and empty state.
- One colour per metric, fixed: hashrate amber, temperature teal, power violet, shares neutral grey (`--metric-*` tokens). Red is only for threshold lines. A second line of the same metric is dashed.
- The time axis covers the whole selected range (`domain` sets another window). Missing data stays empty: a gap of more than about 3 sample intervals breaks the line.
- Lines are straight between points. No smoothing.
- A long series is averaged to at most 180 points. The band shows the lowest and highest value, and the chart and the tooltip say that the numbers are averages.
- X labels are clock times up to 48 hours and dates above, in local time and the clock of the locale.
- Light horizontal grid.
- Y axis with a unit and at most 5 ticks. For hashrate, power and temperature it covers at least 10% below and above the data.
- `expected` (hashrate) and `limit` (temperature) draw a reference line with a short label.
- Legend at the top right, only for two or more series.

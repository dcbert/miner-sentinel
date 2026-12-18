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

## Brand amber

Amber (`primary`) is allowed only for:

1. the logo,
2. the active navigation item,
3. one primary button per view,
4. the hashrate series in charts.

## Destructive red

Use `destructive` only for delete, reboot and loss. Button text on it reaches 4.5:1. For red text on a card use `text-status-critical-fg`, not `text-destructive`.

## Type and spacing

- Type sizes: 12, 14, 16, 20, 24 and 32 px. Weights 400, 500 and 600. No `text-[..]`.
- Spacing on a 4 px grid. Card padding 16 px on a phone and 24 px on a desktop. Grid gap 16 px. Section gap 24 px.
- Radius `lg` for cards and `md` for controls.

## Shared components

Use one component for each job: `KpiCard`, `StatusBadge`, `MakeBadge` and `InfoRow`. Do not add a second one.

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

- Use `MetricChart` (`frontend/src/components/charts/`) for every chart. Do not use Recharts directly in a page.
- One colour per metric, fixed: hashrate amber, temperature teal, power violet, shares neutral grey (`--metric-*` tokens). Red is only for threshold lines.
- Light horizontal grid.
- Y axis with a unit and at most 5 ticks.
- Legend at the top right.
- Gaps are not joined.

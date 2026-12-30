/** Small hashrate trend; a null point is a gap. Decorative: the numbers are in the row. */
export default function Sparkline({ values = [], width = 96, height = 24, color = 'var(--metric-hashrate)', stretch = false, className }) {
  const known = values.filter((v) => v != null)
  if (known.length < 2) return null
  const max = Math.max(...known)
  const low = Math.min(...known, max * 0.8)
  const span = max - low || 1
  const step = width / (values.length - 1)
  let pen = 'M'
  const path = values
    .map((v, i) => {
      if (v == null) {
        pen = 'M'
        return ''
      }
      const point = `${pen}${(i * step).toFixed(1)},${(height - 1 - ((v - low) / span) * (height - 2)).toFixed(1)}`
      pen = 'L'
      return point
    })
    .join('')
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} preserveAspectRatio={stretch ? 'none' : undefined} aria-hidden>
      <path d={path} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

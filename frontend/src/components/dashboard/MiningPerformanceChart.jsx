import MetricChart from '@/components/charts/MetricChart'
import { formatHashrate } from '@/lib/formatters'

const SERIES = [
  { key: 'hashrate_ghs', name: 'Hashrate', metric: 'hashrate', type: 'area', format: formatHashrate },
]

export default function MiningPerformanceChart({
  data,
  rangeHours = 24,
  incidents = [],
  bucketHours,
}) {
  if (!data || data.length === 0) {
    return <div className="flex items-center justify-center h-full text-muted-foreground">No data available</div>
  }

  // Map incident timestamps onto nearest chart x-key ("hour")
  const markerXs = []
  if (incidents?.length && data.length) {
    const points = data.map((d) => ({
      key: d.hour,
      t: new Date(d.hour).getTime(),
    })).filter((p) => !Number.isNaN(p.t))
    for (const ev of incidents) {
      const et = new Date(ev.created_at).getTime()
      if (Number.isNaN(et) || !points.length) continue
      let best = points[0]
      let bestDist = Math.abs(points[0].t - et)
      for (const p of points) {
        const dist = Math.abs(p.t - et)
        if (dist < bestDist) {
          best = p
          bestDist = dist
        }
      }
      if (!markerXs.find((m) => m.x === best.key && m.id === ev.id)) {
        markerXs.push({
          x: best.key,
          id: ev.id,
          label: ev.event_type,
          severity: ev.severity,
        })
      }
    }
  }

  return (
    <MetricChart data={data} series={SERIES} xKey="hour" rangeHours={rangeHours} markers={markerXs} bucketHours={bucketHours} />
  )
}

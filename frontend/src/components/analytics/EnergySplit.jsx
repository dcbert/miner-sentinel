import CardHeading from '@/components/analytics/CardHeading'
import MakeBadge from '@/components/devices/MakeBadge'
import { Card, CardContent } from '@/components/ui/card'
import { formatEnergy, formatPercent, formatPower } from '@/lib/formatters'
import { Zap } from 'lucide-react'

/** Devices sorted by daily energy use, each with a share bar. */
export default function EnergySplit({ energy }) {
  const devices = (energy?.devices || [])
    .map((d) => ({ ...d, kwhPerDay: ((d.power_watts || 0) / 1000) * 24 }))
    .sort((a, b) => b.kwhPerDay - a.kwhPerDay)
  const totalKwh = devices.reduce((sum, d) => sum + d.kwhPerDay, 0)

  return (
    <Card>
      <CardHeading icon={Zap} title="Energy split" description="Daily energy use by device" />
      <CardContent className="space-y-4">
        <div className="rounded-lg bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">Total power draw</p>
          <p className="text-2xl font-bold">{formatPower(energy?.current_power_watts)}</p>
        </div>
        {devices.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No device data available</p>
        ) : (
          <ul className="space-y-3">
            {devices.map((device) => {
              const share = totalKwh > 0 ? (device.kwhPerDay / totalKwh) * 100 : 0
              return (
                <li key={`${device.make}-${device.device_id ?? device.device_name}`}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">{device.device_name || 'Unknown'}</span>
                      <MakeBadge make={device.make} />
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatEnergy(device.kwhPerDay)}/day
                      <span className="ml-2 text-muted-foreground">{formatPercent(share, 0)}</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

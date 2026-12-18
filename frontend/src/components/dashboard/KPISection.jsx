import {
    Award,
    Cpu,
    Network,
    Power,
    Shield,
    TrendingUp,
    Zap
} from 'lucide-react'
import KPICard from './KPICard'
import { formatEfficiency, formatEnergy, formatHashrate, formatPercent, formatPower, formatShares } from '@/lib/formatters'
import { getBestShare, getBestShareTimestamp, getBestShareValue } from './shareUtils'

export default function KPISection({ analytics, mining, hardware, pool }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <KPICard
        title="Total Hashrate"
        value={formatHashrate(mining.current.total_hashrate_ghs)}
        subtitle="Fleet sum, device-reported"
        icon={Cpu}
        trend={{
          icon: TrendingUp,
          color: "text-status-online-fg",
          text: `${formatPercent(mining.period.hashrate_stability)} stable`
        }}
      />

      <KPICard
        title="Share Performance"
        value={formatPercent(mining.current.acceptance_rate)}
        subtitle={`${formatShares(mining.current.total_shares_accepted)} accepted`}
        icon={Network}
        progress={mining.current.acceptance_rate}
      />

      <KPICard
        title="Best Share"
        value={getBestShare(mining, pool)}
        subtitle={getBestShareValue(mining, pool) ? 'Difficulty target' : 'Searching for shares...'}
        icon={Award}
        trend={{
          icon: Shield,
          color: "text-muted-foreground",
          text: `Last found: ${getBestShareTimestamp(mining, pool)}`
        }}
        className={getBestShareValue(mining, pool) ? '' : 'text-muted-foreground'}
      />

      <KPICard
        title="Mining Efficiency"
        value={formatEfficiency(hardware.health.power_efficiency_gh_per_watt)}
        subtitle={`${formatPower(hardware.current.total_power_watts)} total power`}
        icon={Zap}
        trend={{
          icon: Power,
          color: "text-muted-foreground",
          text: `${formatEnergy((hardware.current.total_power_watts / 1000) * 24, 1)}/day`
        }}
      />
    </div>
  )
}
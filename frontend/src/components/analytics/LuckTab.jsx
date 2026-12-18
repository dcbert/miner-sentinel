import CardHeading from '@/components/analytics/CardHeading'
import { BLOCKS_PER_DAY } from '@/components/analytics/assumptions'
import MetricChart from '@/components/charts/MetricChart'
import MakeBadge from '@/components/devices/MakeBadge'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  formatAxisDifficulty,
  formatDate,
  formatDifficulty,
  formatHashrate,
  formatMoney,
  formatNumber,
  formatOdds,
} from '@/lib/formatters'
import {
  Activity,
  Award,
  Dices,
  Flame,
  Globe,
  GraduationCap,
  Hash,
  Medal,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react'

const BEST_SHARES_SERIES = [
  { key: 'bestEver', name: 'Best ever', metric: 'shares', type: 'area', format: formatDifficulty, tickFormat: formatAxisDifficulty },
  { key: 'bestSession', name: 'Best session', metric: 'shares', dashed: true, format: formatDifficulty },
]

const formatProbability = (prob) => {
  if (prob === null || prob === undefined) return '0.0000'
  return Math.min(Math.max(Number(prob), 0), 100).toFixed(4)
}

const formatWaitTime = (years) => {
  if (!Number.isFinite(years)) return 'Extremely unlikely'
  if (years >= 1000000) return `${(years / 1000000).toFixed(1)}M years`
  if (years >= 1000) return `${(years / 1000).toFixed(1)}K years`
  if (years >= 1) return `${years.toFixed(0)} years`
  const days = years * 365
  if (days >= 1) return `${days.toFixed(0)} days`
  return `${(days * 24).toFixed(0)} hours`
}

const MEDAL_TONES = ['text-primary', 'text-muted-foreground', 'text-muted-foreground/60']

function PredictionCard({ prediction }) {
  const probabilities = prediction?.probability_to_beat_current_best || {}
  const windows = [
    ['Within 1 hour', Math.min(probabilities['1_hour'] || 0, 100)],
    ['Within 24 hours', Math.min(probabilities['24_hours'] || 0, 100)],
    ['Within 7 days', Math.min(probabilities['7_days'] || 0, 100)],
  ]

  return (
    <Card>
      <CardHeading
        icon={Target}
        title="Best difficulty prediction"
        description="When will you beat your current best?"
      />
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3 sm:p-4">
          <div>
            <p className="text-xs text-muted-foreground sm:text-sm">Current all-time best</p>
            <p className="text-2xl font-bold text-primary">{formatDifficulty(prediction?.all_time_best_difficulty || 0)}</p>
            {prediction?.all_time_best_timestamp && (
              <p className="text-xs text-muted-foreground">Achieved {formatDate(prediction.all_time_best_timestamp)}</p>
            )}
          </div>
          <Award className="h-10 w-10 text-primary/30" aria-hidden />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-primary/5 p-3">
            <div className="mb-1 flex items-center gap-2 text-xs sm:text-sm font-medium">
              <Timer className="h-4 w-4 text-primary" aria-hidden />
              Expected time to new best
            </div>
            <p className="text-xl font-bold text-primary">{prediction?.expected_time_to_beat?.formatted || 'N/A'}</p>
            <p className="mt-1 text-xs text-muted-foreground">Based on your current hashrate</p>
          </div>
          <div className="rounded-lg border p-3">
            <div className="mb-1 flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
              <Activity className="h-4 w-4" aria-hidden />
              Combined hashrate
            </div>
            <p className="text-xl font-semibold">{formatHashrate(prediction?.current_hashrate_ghs)}</p>
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-medium">Probability of beating current best</h4>
          {windows.map(([label, value]) => (
            <div key={label}>
              <div className="mb-1 flex justify-between text-xs sm:text-sm">
                <span>{label}</span>
                <span className="font-medium">{formatProbability(value)}%</span>
              </div>
              <Progress value={value} className="h-2" />
            </div>
          ))}
        </div>

        <p className="rounded-lg bg-muted/30 p-3 text-xs text-muted-foreground sm:text-sm">
          <strong>How it works:</strong> each hash has a 1/{prediction?.all_time_best_formatted || 'D'} chance of
          beating your current best. At {formatHashrate(prediction?.current_hashrate_ghs)}, you make about{' '}
          {formatNumber((prediction?.current_hashrate_ghs || 0) * 1e9 * 3600, 0)} attempts per hour.
        </p>
      </CardContent>
    </Card>
  )
}

function TopSharesTable({ topShares }) {
  return (
    <Card>
      <CardHeading icon={Award} title="Top 10 best shares" description="All-time highest difficulty shares" />
      <CardContent className="px-2 sm:px-6">
        {topShares.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No best shares recorded yet</p>
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[320px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">#</TableHead>
                  <TableHead>Difficulty</TableHead>
                  <TableHead className="hidden sm:table-cell">Device</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topShares.map((share, i) => (
                  <TableRow key={i}>
                    <TableCell className="text-sm">
                      <span className="inline-flex items-center gap-1.5">
                        {i < 3 && <Medal className={`h-4 w-4 ${MEDAL_TONES[i]}`} aria-hidden />}
                        {i + 1}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-bold sm:text-sm">
                      {share.difficulty_formatted}
                      <span className="block text-[10px] font-normal text-muted-foreground sm:hidden">
                        {share.device_name || 'Unknown'}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className="flex items-center gap-2">
                        {share.device_name}
                        <MakeBadge make={share.make} />
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground sm:text-sm">{formatDate(share.timestamp)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function BestSharesHistory({ dailyBests, rangeLabel, rangeHours }) {
  const chartData = dailyBests.map((item) => ({
    date: item.date,
    bestEver: item.best_difficulty || 0,
    bestSession: item.best_session_difficulty || 0,
  }))
  const nonZeroPoints = chartData.filter((d) => d.bestEver > 0 || d.bestSession > 0).length

  return (
    <Card>
      <CardHeading
        icon={TrendingUp}
        title={`Best shares history${rangeLabel ? ` (${rangeLabel})` : ''}`}
        description={`Daily best shares: all-time best vs session best${
          nonZeroPoints > 0 && nonZeroPoints < 3 ? ' · sparse data in this window' : ''
        }`}
      />
      <CardContent className="px-2 sm:px-6">
        {nonZeroPoints === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No best-share samples in this range yet.</p>
        ) : (
          <div className="h-64 sm:h-80">
            <MetricChart data={chartData} series={BEST_SHARES_SERIES} xKey="date" rangeHours={rangeHours} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function BlockOdds({ totalHashrateGhs, assumptions }) {
  const { networkHashrateEhs, blockRewardBtc, btcPrice } = assumptions
  const perBlock = totalHashrateGhs / 1e9 / networkHashrateEhs
  const over = (blocks) => 1 - Math.pow(1 - perBlock, blocks)
  const waitYears = perBlock > 0 ? 1 / (perBlock * BLOCKS_PER_DAY) / 365 : Infinity

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeading icon={Dices} title="Chance per block" />
          <CardContent>
            <div className="text-2xl font-bold">{formatOdds(perBlock, 'per block')}</div>
            <p className="mt-1 text-xs text-muted-foreground">One block every 10 minutes on average</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeading icon={Timer} title="Expected wait" />
          <CardContent>
            <div className="text-2xl font-bold">{formatWaitTime(waitYears)}</div>
            <p className="mt-1 text-xs text-muted-foreground">Statistical average to find a block</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeading icon={Award} title="Block reward" />
          <CardContent>
            <div className="text-2xl font-bold">{blockRewardBtc} BTC</div>
            <p className="mt-1 text-xs text-muted-foreground">
              About {formatMoney(blockRewardBtc * btcPrice, 'USD', { decimals: 0 })} if you win
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeading
          icon={Hash}
          title="Block odds"
          description={`Your ${formatHashrate(totalHashrateGhs)} against the network's ${formatHashrate(networkHashrateEhs, 'EH/s')}`}
        />
        <CardContent>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ['Per block (10 min)', formatOdds(perBlock, 'per block')],
              ['Per day', formatOdds(over(BLOCKS_PER_DAY), 'per day')],
              ['Per year', formatOdds(over(BLOCKS_PER_DAY * 365), 'per year')],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-base font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground sm:text-sm">
            Your share of the network hashrate: {formatOdds(perBlock, 'of the network')}.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

const REASONS = [
  { icon: Dices, title: 'The lottery', text: 'Any hash could be the winning one. Find a block and the whole reward is yours.' },
  { icon: Globe, title: 'Decentralization', text: 'Your hashpower helps secure and decentralize Bitcoin.' },
  { icon: GraduationCap, title: 'Learn Bitcoin', text: 'Hands-on experience with proof-of-work mining.' },
  { icon: Flame, title: 'Space heater', text: 'Turn electricity into heat and lottery tickets.' },
]

function WhySoloMine() {
  return (
    <Card>
      <CardHeading icon={Dices} title="Why solo mine?" />
      <CardContent>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {REASONS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              </div>
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-xs text-muted-foreground sm:text-sm">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export default function LuckTab({ prediction, topShares, rangeLabel, rangeHours, assumptions }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PredictionCard prediction={prediction} />
        <TopSharesTable topShares={topShares} />
      </div>
      <BestSharesHistory
        dailyBests={prediction.daily_best_shares || []}
        rangeLabel={rangeLabel}
        rangeHours={rangeHours}
      />
      <BlockOdds totalHashrateGhs={prediction.current_hashrate_ghs || 0} assumptions={assumptions} />
      <WhySoloMine />
    </div>
  )
}

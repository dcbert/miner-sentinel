import StatusBadge from '@/components/status/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatHashrate, formatNumber, formatPower, formatTemp, MISSING } from '@/lib/formatters'

const STEP_BADGE = {
  ok: ['ok', 'Within limits'],
  running: ['warning', 'Running'],
  limit: ['critical', 'Limit reached'],
  low_hashrate: ['critical', 'Hashrate too low'],
  not_applied: ['critical', 'Not applied'],
  no_answer: ['critical', 'No answer'],
  interrupted: ['warning', 'Interrupted'],
}

const CELL = 'px-2 py-2 text-sm sm:px-3 sm:py-2'
const HEAD = 'h-9 px-2 text-xs sm:h-9 sm:px-3 sm:text-xs'
const NUM = `${CELL} hidden whitespace-nowrap text-right tabular-nums md:table-cell`
const NUM_HEAD = `${HEAD} hidden whitespace-nowrap text-right md:table-cell`

export function describeStep(step) {
  if (step.workmode !== undefined && step.workmode !== null) return step.label
  return `${step.frequency} MHz / ${step.voltage} mV`
}

function readings(s) {
  return [
    s.hashrate_ghs != null ? formatHashrate(s.hashrate_ghs) : MISSING,
    s.power_w ? formatPower(s.power_w) : MISSING,
    s.efficiency_j_th != null ? `${formatNumber(s.efficiency_j_th, 1)} J/TH` : MISSING,
    s.temp_c != null ? formatTemp(s.temp_c, 1) : MISSING,
    s.vr_temp_c != null ? formatTemp(s.vr_temp_c, 1) : MISSING,
  ]
}

export default function TuneSteps({ run }) {
  const best = run.result?.best_index
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className={HEAD}>Step</TableHead>
          <TableHead className={HEAD}>Setting</TableHead>
          <TableHead className={NUM_HEAD}>Hashrate</TableHead>
          <TableHead className={NUM_HEAD}>Power</TableHead>
          <TableHead className={NUM_HEAD}>J/TH</TableHead>
          <TableHead className={NUM_HEAD}>Chip</TableHead>
          <TableHead className={NUM_HEAD}>VR</TableHead>
          <TableHead className={HEAD}>Result</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {run.steps.map((s) => {
          const [status, word] = STEP_BADGE[s.status] || ['unknown', s.status]
          const [hashrate, power, efficiency, chip, vr] = readings(s)
          return (
            <TableRow key={s.index} data-testid={`tune-step-${s.index}`}>
              <TableCell className={`${CELL} tabular-nums`}>{s.index + 1}</TableCell>
              <TableCell className={CELL}>
                <span className="whitespace-nowrap tabular-nums">{describeStep(s)}</span>
                {run.status === 'completed' && best === s.index && (
                  <Badge variant="neutral" className="ml-2">Applied</Badge>
                )}
                {s.hashrate_ghs != null && (
                  <p className="tabular-nums text-muted-foreground md:hidden">
                    {[hashrate, power, chip].filter((v) => v !== MISSING).join(', ')}
                  </p>
                )}
              </TableCell>
              <TableCell className={NUM}>{hashrate}</TableCell>
              <TableCell className={NUM}>{power}</TableCell>
              <TableCell className={NUM}>{efficiency.replace(' J/TH', '')}</TableCell>
              <TableCell className={NUM}>{chip}</TableCell>
              <TableCell className={NUM}>{vr}</TableCell>
              <TableCell className={CELL}>
                <StatusBadge status={status} className="whitespace-nowrap">{word}</StatusBadge>
                {s.reason && <p className="mt-1 text-muted-foreground">{s.reason}</p>}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

import MakeBadge from '@/components/devices/MakeBadge'
import { deviceDetailPath } from '@/lib/devices'
import { cn, touchTarget } from '@/lib/utils'
import { Link } from 'react-router-dom'

export default function MinerLink({ miner }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <Link
        to={deviceDetailPath(miner.make, miner.device_id)}
        className={cn(touchTarget, 'rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring')}
      >
        {miner.name}
      </Link>
      <MakeBadge make={miner.make} />
    </span>
  )
}

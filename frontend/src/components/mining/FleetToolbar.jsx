import { Input } from '@/components/ui/input'
import Segmented from '@/components/ui/segmented'
import { Select, SelectOption } from '@/components/ui/select'
import { makeLabel } from '@/lib/devices'
import { LayoutGrid, List, Search } from 'lucide-react'

const STATUSES = [
  { value: 'all', label: 'All' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
]

const VIEWS = [
  ['table', 'Table view', List],
  ['cards', 'Card view', LayoutGrid],
].map(([value, name, Icon]) => ({
  value,
  label: (
    <span title={name}>
      <Icon className="h-4 w-4" aria-hidden />
      <span className="sr-only">{name}</span>
    </span>
  ),
}))

export default function FleetToolbar({ search, status, make, makeCounts, view, onChange }) {
  const makes = Object.keys(makeCounts).sort()
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative sm:w-64">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={search}
          onChange={(e) => onChange('search', e.target.value)}
          placeholder="Search name, ID or IP"
          aria-label="Search miners"
          className="h-11 pl-9 sm:h-10"
        />
      </div>
      <div className="flex gap-2">
        <Segmented
          label="Status"
          value={status}
          options={STATUSES}
          onChange={(value) => onChange('status', value)}
          className="flex-1 sm:flex-none"
        />
        {makes.length > 1 && (
          <Select
            value={make}
            onValueChange={(value) => onChange('make', value)}
            aria-label="Make"
            className="h-11 w-36 pr-9 sm:h-10"
          >
            <SelectOption value="all">All makes</SelectOption>
            {makes.map((m) => (
              <SelectOption key={m} value={m}>
                {makeLabel(m)} ({makeCounts[m]})
              </SelectOption>
            ))}
          </Select>
        )}
      </div>
      <Segmented
        label="View"
        value={view}
        options={VIEWS}
        onChange={(value) => onChange('view', value)}
        className="ml-auto hidden md:flex"
      />
    </div>
  )
}

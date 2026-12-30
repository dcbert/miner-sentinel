import MakeBadge from '@/components/devices/MakeBadge'
import Section from '@/components/settings/Section'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'

export default function DiscoverMiners({ onAdded }) {
  const [subnet, setSubnet] = useState('')
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState(null)
  const [error, setError] = useState(null)

  const discover = async (event) => {
    event.preventDefault()
    setSearching(true)
    setError(null)
    try {
      const cidr = subnet.trim()
      const res = await api.post('/api/devices/discover/', cidr ? { cidr } : {})
      setFound(res.data?.devices || [])
    } catch (err) {
      setError(err.response?.data?.error || 'LAN discovery failed')
    } finally {
      setSearching(false)
    }
  }

  const add = async (item) => {
    setError(null)
    try {
      await api.post('/api/devices/', {
        device_id: item.suggested_device_id || item.ip_address.replace(/\./g, '-'),
        device_name: item.suggested_name || item.ip_address,
        make: item.make,
        ip_address: item.ip_address,
        port: item.port,
        protocol: item.protocol,
        is_active: true,
      })
      toast({ title: `Added ${item.suggested_name || item.ip_address}` })
      setFound((list) =>
        list.map((d) => (d.ip_address === item.ip_address ? { ...d, already_registered: true } : d)),
      )
      onAdded()
    } catch (err) {
      setError(err.response?.data?.device_id?.[0] || err.response?.data?.detail || 'Failed to add the miner')
    }
  }

  return (
    <Section title="Search your network" description="Finds AxeOS and Avalon miners.">
      <form onSubmit={discover} className="flex flex-col gap-2 py-3 sm:flex-row">
        <Input
          value={subnet}
          onChange={(e) => setSubnet(e.target.value)}
          placeholder="e.g. 192.168.0.0/24"
          aria-label="Subnet to scan"
          aria-describedby="subnet-hint"
          className="h-11 min-w-0 sm:h-10 sm:w-64"
        />
        <Button type="submit" variant="outline" disabled={searching} className="h-11 shrink-0 sm:h-10">
          {searching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {searching ? 'Scanning…' : 'Discover LAN'}
        </Button>
      </form>
      <p id="subnet-hint" className="text-sm text-muted-foreground">
        Leave the subnet empty to search around the miners you already have.
      </p>
      {error && <p role="alert" className="pt-2 text-sm text-status-critical-fg">{error}</p>}
      <div role="status">
        {!searching && found && (
          <p className="pt-4 text-sm font-medium">
            {found.length === 0 ? 'No miners found' : `${found.length} found`}
          </p>
        )}
      </div>
      {found?.length > 0 && (
        <ul>
          {found.map((item) => (
            <li
              key={`${item.make}-${item.ip_address}`}
              className="flex items-center justify-between gap-3 border-b py-3 last:border-0"
            >
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">{item.suggested_name || item.ip_address}</span>
                  <MakeBadge make={item.make} className="shrink-0" />
                </div>
                <p className="break-all font-mono text-sm text-muted-foreground">
                  {item.ip_address}
                  {item.port ? `:${item.port}` : ''}
                  {item.model ? ` · ${item.model}` : ''}
                </p>
              </div>
              {item.already_registered ? (
                <Badge variant="neutral">Already added</Badge>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => add(item)}
                  aria-label={`Add ${item.suggested_name || item.ip_address}`}
                >
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

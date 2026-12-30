import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import { eventDevicePath } from '@/lib/activity'
import api from '@/lib/api'
import { formatTimestamp } from '@/lib/formatters'
import { Trophy } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const REFRESH_MS = 60000

export default function BlockFoundBanner() {
  const [events, setEvents] = useState([])
  const [saving, setSaving] = useState(null)
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      const res = await api.get('/api/activity/', {
        params: { event_type: 'block_found', kind: 'all', limit: 20 },
      })
      const results = res?.data?.results || []
      setEvents(results.filter((e) => e.event_type === 'block_found' && !e.acknowledged_at))
    } catch {
      // keep what is on screen until the next refresh
    }
  }, [])

  useEffect(() => {
    load()
    const interval = setInterval(load, REFRESH_MS)
    return () => clearInterval(interval)
  }, [load])

  const acknowledge = async (id) => {
    setSaving(id)
    try {
      await api.post(`/api/activity/${id}/acknowledge/`)
      setEvents((list) => list.filter((e) => e.id !== id))
    } catch {
      toast({
        title: 'Could not acknowledge',
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setSaving(null)
    }
  }

  if (events.length === 0) return null

  return (
    <div className="mb-4 space-y-2 sm:mb-6">
      {events.map((event) => (
        <Alert key={event.id} className="border-status-online/30 bg-status-online/10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <Trophy className="h-5 w-5 shrink-0 text-status-online-fg" aria-hidden />
              <div className="min-w-0 break-words">
                <AlertTitle>Block found</AlertTitle>
                <AlertDescription>
                  {event.message}
                  <span className="block text-xs text-muted-foreground">
                    {formatTimestamp(event.created_at)}
                  </span>
                </AlertDescription>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="outline" className="h-11 sm:h-9" onClick={() => navigate(eventDevicePath(event))}>
                View miner
              </Button>
              <Button size="sm" variant="ghost" className="h-11 sm:h-9" disabled={saving === event.id} onClick={() => acknowledge(event.id)}>
                Acknowledge
              </Button>
            </div>
          </div>
        </Alert>
      ))}
    </div>
  )
}

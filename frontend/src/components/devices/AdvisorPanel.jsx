/**
 * Advisor panel: ranked next actions with one-click control hooks.
 */
import {
  AlertTriangle,
  ChevronDown,
  Lightbulb,
  Loader2,
  Thermometer,
  WifiOff,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { deviceDetailPath } from '@/lib/devices'
import { cn } from '@/lib/utils'

const KIND_META = {
  offline: { icon: WifiOff, tone: 'text-status-critical-fg bg-status-critical/10 border-status-critical/20' },
  temperature: { icon: Thermometer, tone: 'text-status-warning-fg bg-status-warning/10 border-status-warning/20' },
  thermal: { icon: Thermometer, tone: 'text-status-warning-fg bg-status-warning/10 border-status-warning/20' },
  default: { icon: AlertTriangle, tone: 'text-status-warning-fg bg-status-warning/10 border-status-warning/20' },
}

function kindMeta(kind) {
  const key = Object.keys(KIND_META).find((k) => (kind || '').includes(k))
  return KIND_META[key] || KIND_META.default
}

export default function AdvisorPanel() {
  const navigate = useNavigate()
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [expanded, setExpanded] = useState(false)

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const res = await api.get('/api/advisor/')
      setSuggestions(res.data?.suggestions || [])
    } catch (err) {
      console.error(err)
      setSuggestions([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function runControl(device, control) {
    if (!device?.make || !device?.device_id || !control?.action) return
    const key = `${device.make}:${device.device_id}:${control.action}`
    setBusy(key)
    try {
      await api.post(`/api/devices/${device.make}/${device.device_id}/control/`, {
        action: control.action,
        params: control.params || {},
      })
      toast({ title: `${control.action} sent`, description: device.name })
      await load()
    } catch (err) {
      toast({
        title: 'Control failed',
        description: err.response?.data?.error || err.message,
        variant: 'destructive',
      })
    } finally {
      setBusy(null)
    }
  }

  if (loading && suggestions.length === 0) {
    return null
  }

  if (!suggestions.length) {
    return null
  }

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <Lightbulb className="h-4 w-4 text-muted-foreground" />
        <span className="flex-1 text-sm font-medium">
          {suggestions.length} suggestion{suggestions.length === 1 ? '' : 's'}
        </span>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', expanded && 'rotate-180')}
        />
      </button>
      {expanded && (
      <CardContent className="space-y-2.5">
        {suggestions.slice(0, 6).map((s, idx) => {
          const meta = kindMeta(s.kind)
          const Icon = meta.icon
          return (
            <div
              key={`${s.kind}-${s.device?.device_id || 'global'}-${idx}`}
              className="flex flex-col gap-3 rounded-xl border border-border/60 bg-card/50 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 gap-3">
                <div
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                    meta.tone,
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug">{s.title}</p>
                  {s.detail && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0 sm:justify-end">
                {s.href && (
                  <Button size="sm" variant="outline" onClick={() => navigate(s.href)}>
                    Open
                  </Button>
                )}
                {s.device && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate(deviceDetailPath(s.device.make, s.device.device_id))}
                  >
                    Details
                  </Button>
                )}
                {(s.actions || []).map((a) => {
                  const key = `${s.device?.make}:${s.device?.device_id}:${a.control?.action}`
                  return (
                    <Button
                      key={a.label}
                      size="sm"
                      disabled={!!busy}
                      onClick={() => {
                        if (a.confirm) {
                          setConfirm({
                            title: a.label,
                            description: `${a.label} on ${s.device?.name || 'device'}?`,
                            run: () => runControl(s.device, a.control),
                          })
                        } else {
                          runControl(s.device, a.control)
                        }
                      }}
                    >
                      {busy === key ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                      {a.label}
                    </Button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </CardContent>
      )}

      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent onClose={() => setConfirm(null)}>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={async () => {
                const run = confirm?.run
                setConfirm(null)
                await run?.()
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

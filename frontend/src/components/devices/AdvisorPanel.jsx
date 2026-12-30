import { ChevronDown, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import StatusIndicator from '@/components/status/StatusIndicator'
import { Button } from '@/components/ui/button'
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
import { useIsAdmin } from '@/lib/AuthContext'
import { deviceDetailPath, deviceApiPath } from '@/lib/devices'
import { cn } from '@/lib/utils'

const dotFor = (kind = '') => (kind.includes('offline') ? 'offline' : 'warning')

/** Suggested next actions below the list, closed by default. */
export default function AdvisorPanel() {
  const navigate = useNavigate()
  const isAdmin = useIsAdmin()
  const [suggestions, setSuggestions] = useState([])
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [expanded, setExpanded] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/api/advisor/')
      setSuggestions(res.data?.suggestions || [])
    } catch (err) {
      console.error(err)
      setSuggestions([])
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
      await api.post(`${deviceApiPath(device.make, device.device_id)}/control/`, {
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

  if (!suggestions.length) {
    return null
  }

  return (
    <section className="pt-2">
      <Button
        variant="ghost"
        className="-ml-3 h-11 gap-2 px-3 sm:h-9"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        {suggestions.length} suggestion{suggestions.length === 1 ? '' : 's'}
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', expanded && 'rotate-180')}
          aria-hidden
        />
      </Button>
      {expanded && (
        <ul className="divide-y border-t">
          {suggestions.slice(0, 6).map((s, idx) => (
            <li
              key={`${s.kind}-${s.device?.device_id || 'global'}-${idx}`}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="flex min-w-0 gap-2 text-sm">
                <StatusIndicator status={dotFor(s.kind)} pulse={false} className="h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium">{s.title}</p>
                  {s.detail && <p className="break-words text-muted-foreground">{s.detail}</p>}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 pl-4 sm:justify-end sm:pl-0">
                {(isAdmin ? s.actions || [] : []).map((a) => {
                  const key = `${s.device?.make}:${s.device?.device_id}:${a.control?.action}`
                  return (
                    <Button
                      key={a.label}
                      size="sm"
                      variant="outline"
                      className="h-11 sm:h-9"
                      disabled={!!busy}
                      onClick={() => {
                        if (a.confirm) {
                          setConfirm({
                            title: a.label,
                            description: `${a.label} on ${s.device?.name || 'this miner'}?`,
                            destructive: ['reboot', 'restart'].includes(a.control?.action),
                            run: () => runControl(s.device, a.control),
                          })
                        } else {
                          runControl(s.device, a.control)
                        }
                      }}
                    >
                      {busy === key ? <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden /> : null}
                      {a.label}
                    </Button>
                  )
                })}
                {s.href && isAdmin && (
                  <Button size="sm" variant="outline" className="h-11 sm:h-9" onClick={() => navigate(s.href)}>
                    Open
                  </Button>
                )}
                {s.device && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-11 sm:h-9"
                    onClick={() => navigate(deviceDetailPath(s.device.make, s.device.device_id))}
                  >
                    Details
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent onClose={() => setConfirm(null)}>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant={confirm?.destructive ? 'destructive' : 'default'}
              onClick={async () => {
                const run = confirm?.run
                setConfirm(null)
                await run?.()
              }}
            >
              {confirm?.title}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

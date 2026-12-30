import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import api from '@/lib/api'
import { makeLabel } from '@/lib/devices'

/**
 * Runs the connection test for the dialog's values; a result only counts while they stay the same.
 * When the miner answers with another firmware than the chosen one, onProtocol gets the right protocol.
 */
export function useConnectionTest({ open, make, ip_address, port, protocol, onProtocol }) {
  const keyFor = (p) => `${make}|${String(ip_address || '').trim()}|${p || ''}`
  const key = keyFor(protocol)
  const [state, setState] = useState(null)
  const latest = useRef({ key, run: 0 })
  latest.current.key = key

  useEffect(() => {
    latest.current.run += 1
    setState(null)
  }, [open])

  /** Resolves to the result, or null when the dialog was closed or edited meanwhile. */
  const run = async () => {
    const id = ++latest.current.run
    setState({ key, testing: true })
    let result
    try {
      const res = await api.post('/api/devices/test-connection/', {
        make,
        ip_address: String(ip_address || '').trim(),
        port: port || null,
        protocol,
      })
      result = res.data
    } catch (err) {
      result = { ok: false, error: err.response?.data?.error || 'The connection test could not run.' }
    }
    if (id !== latest.current.run || key !== latest.current.key) return null
    const found = result.ok && protocol ? result.protocol || protocol : protocol
    setState({ key: keyFor(found), result })
    if (found !== protocol) onProtocol?.(found)
    return result
  }

  const current = state?.key === key ? state : null
  return {
    run,
    testing: Boolean(current?.testing),
    result: current?.result || null,
    failed: current?.result ? !current.result.ok : false,
  }
}

export function ConnectionTest({ test, disabled }) {
  const { result, testing, failed } = test
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" onClick={test.run} disabled={disabled || testing}>
        {testing ? 'Testing…' : 'Test connection'}
      </Button>
      <div role="status" className="text-sm">
        {result?.ok && (
          <p className="flex gap-2 text-status-online-fg">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              Found {makeLabel(result.make)}
              {result.model && result.model !== makeLabel(result.make) ? ` (${result.model})` : ''}
              {result.firmware ? `, firmware ${result.firmware}` : ''}.
            </span>
          </p>
        )}
        {failed && (
          <div className="flex gap-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-status-warning-fg" aria-hidden />
            <div className="min-w-0 space-y-1 break-words">
              <p className="text-status-warning-fg">{result.error}</p>
              <p className="text-muted-foreground">You can still save the miner. It shows as offline until it answers.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

import { ClipboardCopy, RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import api from '@/lib/api'
import { deviceApiPath } from '@/lib/devices'
import { VERSION_LABEL } from '@/lib/release'

/**
 * @param {object} [buttonProps] look of the trigger
 * @param {() => void} [onDone] called when the trigger has done its work
 * @param {React.RefObject<HTMLElement>} [returnFocusRef] focus target after the manual copy dialog
 */
export default function CopyDiagnostics({ make, deviceId, buttonProps, onDone, returnFocusRef }) {
  const [busy, setBusy] = useState(false)
  const [manualText, setManualText] = useState(null)
  const textRef = useRef(null)

  const copy = async () => {
    setBusy(true)
    try {
      const { data } = await api.get(`${deviceApiPath(make, deviceId)}/diagnostics/`, {
        params: { app_version: VERSION_LABEL },
      })
      try {
        // Missing on plain http, and refused by some browsers after a slow request
        await navigator.clipboard.writeText(data.text)
        toast({ title: 'Diagnostics copied', description: 'Paste the text into your issue.' })
      } catch {
        setManualText(data.text)
      }
    } catch (error) {
      toast({
        title: 'Could not get diagnostics',
        description: error.response?.data?.error || 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
      onDone?.()
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" {...buttonProps} onClick={copy} disabled={busy}>
        {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ClipboardCopy className="h-4 w-4" />}
        Copy diagnostics
      </Button>
      <Dialog open={manualText !== null} onOpenChange={(open) => !open && setManualText(null)}>
        <DialogContent
          className="sm:max-w-2xl"
          onCloseAutoFocus={(event) => {
            if (!returnFocusRef?.current) return
            event.preventDefault()
            returnFocusRef.current.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>Diagnostics</DialogTitle>
            <DialogDescription>
              Your browser did not allow copying. Select the text and copy it yourself.
            </DialogDescription>
          </DialogHeader>
          <textarea
            ref={textRef}
            readOnly
            aria-label="Diagnostics text"
            value={manualText || ''}
            onFocus={(event) => event.target.select()}
            className="h-64 w-full min-w-0 resize-none rounded-md border border-input bg-background p-3 font-mono text-xs"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => textRef.current?.focus()}>
              Select all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

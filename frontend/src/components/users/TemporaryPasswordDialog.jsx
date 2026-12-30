import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Check, ClipboardCopy } from 'lucide-react'
import { useRef, useState } from 'react'

export default function TemporaryPasswordDialog({ result, onClose }) {
  const [copied, setCopied] = useState(null)
  const inputRef = useRef(null)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.password)
      setCopied(true)
    } catch {
      // Plain http has no clipboard API
      inputRef.current?.select()
      setCopied(document.execCommand?.('copy') === true)
    }
  }

  const close = () => {
    setCopied(null)
    onClose()
  }

  return (
    <Dialog open={!!result} onOpenChange={(open) => !open && close()}>
      <DialogContent onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Temporary password for {result?.username}</DialogTitle>
          <DialogDescription>
            It works for 24 hours, and the user must choose a new password after login.
          </DialogDescription>
        </DialogHeader>
        <Input
          ref={inputRef}
          readOnly
          aria-label="Temporary password"
          autoComplete="off"
          value={result?.password || ''}
          onFocus={(event) => event.target.select()}
          className="h-14 text-center font-mono text-xl font-medium"
        />
        <p className="text-sm font-medium text-status-warning-fg">Copy it now. It is shown only once.</p>
        <Button onClick={copy} className="h-11">
          {copied ? <Check className="mr-2 h-4 w-4" /> : <ClipboardCopy className="mr-2 h-4 w-4" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        {copied === false && (
          <p role="alert" className="text-sm text-muted-foreground">
            Your browser did not allow copying. Select the password and copy it yourself.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

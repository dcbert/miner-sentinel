import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useState } from 'react'

const Command = ({ children }) => (
  <code className="block break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs">
    {children}
  </code>
)

export default function LoginHelp() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="link" size="sm" className="w-full text-muted-foreground" onClick={() => setOpen(true)}>
        Forgot your password?
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forgot your password?</DialogTitle>
            <DialogDescription>
              MinerSentinel sends no e-mail. An admin can reset your password in Settings → Users. Without an
              admin, run one command on the server. No data is lost.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <h3 className="font-medium">Docker</h3>
            <p className="text-muted-foreground">On the server, run:</p>
            <Command>docker exec -it minersentinel-backend python manage.py reset_password</Command>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-medium">Umbrel</h3>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>
                Never changed the password? Right-click the MinerSentinel icon. Umbrel shows the default username
                and password.
              </li>
              <li>Otherwise open Settings → Advanced settings → Terminal → App → MinerSentinel.</li>
              <li>Type this and press Enter:</li>
            </ol>
            <Command>python manage.py reset_password</Command>
          </div>
          <p className="text-sm text-muted-foreground">
            Then log in with the temporary password (it works for 24 hours) and choose a new one.
          </p>
        </DialogContent>
      </Dialog>
    </>
  )
}

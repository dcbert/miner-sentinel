import SettingRow from '@/components/layout/SettingRow'
import Section from '@/components/settings/Section'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import Field from '@/components/users/Field'
import PasswordForm from '@/components/users/PasswordForm'
import { readErrors } from '@/components/users/errors'
import api from '@/lib/api'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'

function UsernameForm({ user, onChanged }) {
  const [username, setUsername] = useState(user.username)
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({ fields: {}, message: '' })
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setErrors({ fields: {}, message: '' })
    setBusy(true)
    try {
      const { data } = await api.patch('/api/auth/user/', { username, current_password: password })
      toast({ title: 'Username changed', description: `Log in as ${data.user.username} from now on.` })
      onChanged(data.user)
    } catch (error) {
      setErrors(readErrors(error))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field
        id="account-username"
        label="Username"
        autoComplete="username"
        maxLength={150}
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        error={errors.fields.username}
      />
      <Field
        id="username-password"
        label="Password to confirm"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.fields.current_password}
      />
      {errors.message && (
        <p role="alert" className="text-sm text-status-critical-fg">{errors.message}</p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={busy || !password || username.trim() === user.username}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Change username
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The dialog content is mounted only while open, so that no typed password stays in memory. */
function FormDialog({ open, onClose, title, description, children }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export default function AccountSettings({ user, onChanged }) {
  const [editing, setEditing] = useState(null)
  const close = () => setEditing(null)

  return (
    <Section title="Your account">
      <SettingRow label="Username" hint={`${user.username} · ${user.role === 'admin' ? 'Admin' : 'User'}`}>
        <Button variant="outline" onClick={() => setEditing('username')}>Change username</Button>
      </SettingRow>
      <SettingRow label="Password" hint="A change signs out your other browsers">
        <Button variant="outline" onClick={() => setEditing('password')}>Change password</Button>
      </SettingRow>
      <FormDialog
        open={editing === 'username'}
        onClose={close}
        title="Change username"
        description="You log in with the new name from now on."
      >
        <UsernameForm
          user={user}
          onChanged={(changed) => {
            onChanged(changed)
            close()
          }}
        />
      </FormDialog>
      <FormDialog
        open={editing === 'password'}
        onClose={close}
        title="Change password"
        description="Other browsers where you are logged in are signed out."
      >
        <PasswordForm
          username={user.username}
          className="space-y-4"
          onDone={(changed) => {
            onChanged(changed)
            toast({ title: 'Password changed', description: 'This browser stays logged in.' })
            close()
          }}
        />
      </FormDialog>
    </Section>
  )
}

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectOption } from '@/components/ui/select'
import Field from '@/components/users/Field'
import { readErrors } from '@/components/users/errors'
import api from '@/lib/api'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'

const ROLE_HINT = {
  user: 'A user can see all miners and results, but not control miners or change settings.',
  admin: 'An admin can control miners, change settings and manage users.',
}

const COPY = {
  add: { title: () => 'Add user', confirm: 'Add user', text: () => 'The app makes a temporary password.' },
  reset: {
    title: (name) => `Reset the password of ${name}?`,
    confirm: 'Reset password',
    text: (name) => `${name} is signed out everywhere and gets a temporary password.`,
  },
  role: { title: (name) => `Change the role of ${name}`, confirm: 'Change role', text: () => '' },
  remove: {
    title: (name) => `Remove ${name}?`,
    confirm: 'Remove user',
    text: (name) => `${name} is signed out and cannot log in any more. Miners and data stay.`,
  },
}

function send({ type, user }, { username, role, adminPassword }) {
  const body = { admin_password: adminPassword }
  if (type === 'add') return api.post('/api/users/', { ...body, username, role })
  if (type === 'reset') return api.post(`/api/users/${user.id}/reset-password/`, body)
  if (type === 'role') return api.patch(`/api/users/${user.id}/`, { ...body, role })
  return api.delete(`/api/users/${user.id}/`, { data: body })
}

/** Mount it only while open, so that no typed password stays in memory. */
export default function UserActionDialog({ action, onClose, onDone }) {
  const { type, user } = action
  const [username, setUsername] = useState('')
  const [role, setRole] = useState(type === 'role' && user.role === 'user' ? 'admin' : 'user')
  const [adminPassword, setAdminPassword] = useState('')
  const [errors, setErrors] = useState({ fields: {}, message: '' })
  const [busy, setBusy] = useState(false)
  const copy = COPY[type]
  const text = copy.text(user?.username)

  const submit = async (event) => {
    event.preventDefault()
    setErrors({ fields: {}, message: '' })
    setBusy(true)
    try {
      const { data } = await send(action, { username, role, adminPassword })
      onDone(data?.temporary_password
        ? { username: data.user?.username || user.username, password: data.temporary_password }
        : null)
    } catch (error) {
      setErrors(readErrors(error))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title(user?.username)}</DialogTitle>
          <DialogDescription>{text || ROLE_HINT[role]}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {type === 'add' && (
            <Field
              id="new-username"
              label="Username"
              autoComplete="off"
              autoFocus
              maxLength={150}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={errors.fields.username}
            />
          )}
          {(type === 'add' || type === 'role') && (
            <Field id="user-role" label="Role" error={errors.fields.role}
              hint={type === 'add' ? ROLE_HINT[role] : undefined}>
              <Select id="user-role" value={role} onValueChange={setRole}>
                <SelectOption value="user">User</SelectOption>
                <SelectOption value="admin">Admin</SelectOption>
              </Select>
            </Field>
          )}
          <Field
            id="admin-password"
            label="Your password"
            type="password"
            autoComplete="current-password"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            error={errors.fields.admin_password}
          />
          {errors.message && (
            <p role="alert" className="text-sm text-status-critical-fg">{errors.message}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button
              type="submit"
              variant={type === 'remove' ? 'destructive' : 'default'}
              disabled={busy || !adminPassword || (type === 'add' && !username.trim())}
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {copy.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

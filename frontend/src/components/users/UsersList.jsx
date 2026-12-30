import ErrorState from '@/components/feedback/ErrorState'
import Section from '@/components/settings/Section'
import StatusBadge from '@/components/status/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import TemporaryPasswordDialog from '@/components/users/TemporaryPasswordDialog'
import UserActionDialog from '@/components/users/UserActionDialog'
import api from '@/lib/api'
import { formatRelativeTime } from '@/lib/formatters'
import { KeyRound, Shield, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

const roleLabel = (role) => (role === 'admin' ? 'Admin' : 'User')
const lastLogin = (user) => (user.last_login ? `last login ${formatRelativeTime(user.last_login)}` : 'never logged in')

const ACTIONS = [
  { type: 'reset', label: 'Reset password', name: (u) => `Reset password of ${u}`, Icon: KeyRound },
  { type: 'role', label: 'Change role', name: (u) => `Change role of ${u}`, Icon: Shield },
  { type: 'remove', label: 'Remove', name: (u) => `Remove ${u}`, Icon: Trash2, className: 'text-status-critical-fg hover:text-status-critical-fg' },
]

export default function UsersList() {
  const [users, setUsers] = useState(null)
  const [failed, setFailed] = useState(false)
  const [action, setAction] = useState(null)
  const [temporary, setTemporary] = useState(null)

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/users/')
      setUsers(data.users)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const done = (result) => {
    setAction(null)
    setTemporary(result)
    load()
  }

  const admins = users?.filter((u) => u.role === 'admin' && u.is_active).length

  return (
    <Section
      title="Users"
      description="Admins control miners, change settings and manage users. Users can see everything else."
      actions={<Button onClick={() => setAction({ type: 'add' })}>Add user</Button>}
    >
      {failed && <ErrorState title="Could not load the users" onRetry={load} className="mt-4" />}
      {!users && !failed && <Skeleton className="mt-4 h-16 w-full" />}
      {users && (
        <ul>
          {users.map((user) => (
            <li key={user.id} className="flex min-h-16 items-center justify-between gap-2 border-b py-2 last:border-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-all text-sm font-medium">{user.username}</span>
                  {user.is_you && <Badge variant="neutral">You</Badge>}
                  {!user.is_active && <StatusBadge status="disabled">Disabled</StatusBadge>}
                  {user.must_change_password && (
                    <StatusBadge status="warning">Must change password</StatusBadge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  {roleLabel(user.role)} · {lastLogin(user)}
                </p>
              </div>
              {!user.is_you && (
                <div className="flex shrink-0">
                  {ACTIONS.map(({ type, label, name, Icon, className }) => (
                    <Button
                      key={type}
                      variant="ghost"
                      className={`h-11 w-11 p-0 sm:h-10 sm:w-10 lg:w-auto lg:px-3 ${className || ''}`}
                      title={label}
                      aria-label={name(user.username)}
                      onClick={() => setAction({ type, user })}
                    >
                      <Icon className="h-4 w-4 lg:hidden" />
                      <span className="hidden lg:inline">{label}</span>
                    </Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {admins === 1 && (
        <p className="pt-3 text-sm text-muted-foreground">
          There is only one admin. With a second admin, one can reset the password of the other without the server
          terminal.
        </p>
      )}
      {action && <UserActionDialog action={action} onClose={() => setAction(null)} onDone={done} />}
      <TemporaryPasswordDialog result={temporary} onClose={() => setTemporary(null)} />
    </Section>
  )
}

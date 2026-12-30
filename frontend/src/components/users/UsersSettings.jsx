import AccountSettings from '@/components/users/AccountSettings'
import UsersList from '@/components/users/UsersList'
import { useAuth } from '@/lib/AuthContext'

export default function UsersSettings() {
  const { user, updateUser } = useAuth()
  if (!user) return null
  return (
    <>
      <AccountSettings user={user} onChanged={updateUser} />
      {user.role === 'admin' && <UsersList />}
    </>
  )
}

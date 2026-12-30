import { Button } from '@/components/ui/button'
import AuthShell from '@/components/users/AuthShell'
import PasswordForm from '@/components/users/PasswordForm'
import { APP_NAME, buildTitle } from '@/lib/useDocumentTitle'
import { useEffect } from 'react'

export default function ChoosePasswordPage({ user, onDone, onSignOut }) {
  useEffect(() => {
    document.title = buildTitle({ page: 'Choose a new password' })
    return () => {
      document.title = APP_NAME
    }
  }, [])

  return (
    <AuthShell
      title="Choose a new password"
      description={`${user?.username}, your password is temporary or public. Choose your own before you continue.`}
      footer={
        <Button variant="ghost" className="h-11 w-full sm:h-10" onClick={onSignOut}>
          Sign out
        </Button>
      }
    >
      <PasswordForm
        username={user?.username}
        currentLabel="Current or temporary password"
        className="space-y-4"
        fullWidth
        onDone={onDone}
      />
    </AuthShell>
  )
}

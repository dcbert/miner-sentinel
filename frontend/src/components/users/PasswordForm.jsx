import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import Field from '@/components/users/Field'
import { readErrors } from '@/components/users/errors'
import api from '@/lib/api'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'

export const MIN_PASSWORD_LENGTH = 12
const EMPTY = { current: '', next: '', repeat: '' }

export default function PasswordForm({ username, currentLabel = 'Current password', onDone, className, fullWidth }) {
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({ fields: {}, message: '' })
  const [busy, setBusy] = useState(false)

  const set = (name) => (event) => setValues((v) => ({ ...v, [name]: event.target.value }))
  const fail = (fields) => setErrors({ fields, message: '' })

  const submit = async (event) => {
    event.preventDefault()
    if (!values.current) return fail({ current_password: 'Enter your current password.' })
    if (values.next.length < MIN_PASSWORD_LENGTH) {
      return fail({ new_password: `Use at least ${MIN_PASSWORD_LENGTH} characters.` })
    }
    if (values.next !== values.repeat) return fail({ repeat: 'The two new passwords are not the same.' })
    setErrors({ fields: {}, message: '' })
    setBusy(true)
    try {
      const { data } = await api.post('/api/auth/password/', {
        current_password: values.current,
        new_password: values.next,
      })
      setValues(EMPTY)
      onDone?.(data.user)
    } catch (error) {
      setErrors(readErrors(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className={className} noValidate>
      {/* Tells password managers which account the new password belongs to */}
      <input type="text" autoComplete="username" value={username || ''} readOnly hidden />
      <Field
        id="current-password"
        label={currentLabel}
        type="password"
        autoComplete="current-password"
        value={values.current}
        onChange={set('current')}
        error={errors.fields.current_password}
      />
      <Field
        id="new-password"
        label="New password"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        value={values.next}
        onChange={set('next')}
        error={errors.fields.new_password}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A few words are easy to remember.`}
      />
      <Field
        id="repeat-password"
        label="Repeat new password"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        value={values.repeat}
        onChange={set('repeat')}
        error={errors.fields.repeat}
      />
      {errors.message && (
        <p role="alert" className="text-sm text-status-critical-fg">{errors.message}</p>
      )}
      {fullWidth ? (
        <Button type="submit" disabled={busy} className="h-11 w-full sm:h-10">
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Change password
        </Button>
      ) : (
        <DialogFooter>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Change password
          </Button>
        </DialogFooter>
      )}
    </form>
  )
}

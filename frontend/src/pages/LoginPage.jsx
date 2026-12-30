import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import AuthShell from '@/components/users/AuthShell'
import LoginHelp from '@/components/users/LoginHelp'
import api from '@/lib/api'
import { APP_NAME, buildTitle } from '@/lib/useDocumentTitle'
import { cn } from '@/lib/utils'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export default function LoginPage({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loginError, setLoginError] = useState(null)
  const passwordRef = useRef(null)

  useEffect(() => {
    document.title = buildTitle({ page: 'Sign in' })
    return () => {
      document.title = APP_NAME
    }
  }, [])

  useEffect(() => {
    const fetchCsrfToken = async () => {
      try {
        await api.get('/api/auth/csrf/')
      } catch (error) {
        console.error('Failed to fetch CSRF token:', error)
      }
    }
    fetchCsrfToken()
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!username) {
      setLoginError({ field: 'username', text: 'Enter your username.' })
      document.getElementById('username')?.focus()
      return
    }
    if (!password) {
      setLoginError({ field: 'password', text: 'Enter your password.' })
      passwordRef.current?.focus()
      return
    }
    setLoginError(null)
    setIsLoading(true)

    try {
      const response = await api.post('/api/auth/login/', { username, password })
      if (response.data.success) {
        onLogin({
          token: response.data.token || 'session-active',
          user: response.data.user,
        })
      }
    } catch (error) {
      setLoginError({
        field: 'password',
        text: error.response?.data?.error || error.response?.data?.detail || 'Invalid username or password',
      })
      passwordRef.current?.focus()
    } finally {
      setIsLoading(false)
    }
  }

  const errorProps = (field) =>
    loginError?.field === field
      ? { 'aria-invalid': true, 'aria-describedby': 'login-error' }
      : { 'aria-invalid': false }

  const errorText = (field) =>
    loginError?.field === field && (
      <p id="login-error" role="alert" className="text-sm text-status-critical-fg">
        {loginError.text}
      </p>
    )

  return (
    <AuthShell title="MinerSentinel" description="Sign in to see your miners">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={cn('h-11 sm:h-10', loginError?.field === 'username' && 'border-destructive')}
            readOnly={isLoading}
            {...errorProps('username')}
          />
          {errorText('username')}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              ref={passwordRef}
              onChange={(e) => setPassword(e.target.value)}
              className={cn('h-11 pr-11 sm:h-10', loginError?.field === 'password' && 'border-destructive')}
              readOnly={isLoading}
              {...errorProps('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:right-0.5 sm:h-9 sm:w-9"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
          {errorText('password')}
        </div>

        <Button type="submit" className="h-11 w-full sm:h-10" disabled={isLoading}>
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Signing in…
            </>
          ) : (
            'Sign in'
          )}
        </Button>
      </form>
      <div className="mt-2">
        <LoginHelp />
      </div>
    </AuthShell>
  )
}

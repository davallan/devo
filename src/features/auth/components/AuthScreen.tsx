import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/auth-context'
import { cn } from '@/lib/utils'

const HAS_VISITED_STORAGE_KEY = 'devo:has_visited'

function getInitialAuthMode(): 'signin' | 'signup' {
  if (typeof window === 'undefined') return 'signup'
  try {
    return window.localStorage.getItem(HAS_VISITED_STORAGE_KEY) === 'true' ? 'signin' : 'signup'
  } catch {
    return 'signup'
  }
}

export function AuthScreen() {
  const navigate = useNavigate()
  const { signInWithEmail, signUpWithEmail, signInWithGoogle } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>(getInitialAuthMode)

  useEffect(() => {
    try {
      window.localStorage.setItem(HAS_VISITED_STORAGE_KEY, 'true')
    } catch {
      // Ignore storage quota errors
    }
  }, [])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password)
      } else {
        await signUpWithEmail(email, password)
      }
      void navigate({ to: '/read', replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogle = async () => {
    setError(null)
    setSubmitting(true)
    try {
      await signInWithGoogle()
      void navigate({ to: '/read', replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-8 pt-safe pb-safe">
      <div className="mb-6 flex flex-col items-center text-center">
        <DevoLogo className="mb-2 h-14 w-14" />
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Devo</h1>
        <p className="mt-1 text-sm text-muted-foreground">Daily Word &amp; Prayer</p>
      </div>

      <Card className="w-full max-w-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">{mode === 'signin' ? 'Welcome back' : 'Create account'}</CardTitle>
          <CardDescription>
            {mode === 'signin'
              ? 'Sign in to sync your prayers and reading progress.'
              : 'Sign up to save your prayers and reading progress.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="relative rounded-b-none border-b-0 focus-visible:z-10"
              />
              <Input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                className={cn(
                  'relative focus-visible:z-10',
                  mode === 'signup' ? 'rounded-none border-b-0' : 'rounded-t-none',
                )}
              />
              {mode === 'signup' && (
                <Input
                  type="password"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="relative rounded-t-none focus-visible:z-10"
                />
              )}
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">or</span>
            </div>
          </div>

          <Button type="button" variant="outline" className="w-full" onClick={handleGoogle} disabled={submitting}>
            Continue with Google
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              className="font-medium text-primary underline-offset-4 hover:underline cursor-pointer"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setConfirmPassword('')
                setError(null)
              }}
            >
              {mode === 'signin' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, InputGroup } from '@/components/ui/input'
import { useAuth } from '@/contexts/auth-context'
import { hapticTap } from '@/lib/haptics'

const HAS_VISITED_STORAGE_KEY = 'devo:has_visited'

function getInitialAuthMode(): 'signin' | 'signup' {
  if (typeof window === 'undefined') return 'signup'
  try {
    return window.localStorage.getItem(HAS_VISITED_STORAGE_KEY) === 'true' ? 'signin' : 'signup'
  } catch {
    return 'signup'
  }
}

function formatAuthError(err: unknown, fallback: string): string | null {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : ''

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.'
    case 'auth/email-already-in-use':
      return 'An account with that email already exists.'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked. Please allow popups and try again.'
    default:
      return fallback
  }
}

function markHasVisited(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(HAS_VISITED_STORAGE_KEY, 'true')
  } catch {
    // Ignore storage quota errors
  }
}

const PUBLIC_RETURN_PREFIXES = ['/read', '/bible', '/welcome']

function resolvePublicReturnHref(redirect: string | undefined): string {
  if (!redirect) return '/read'
  const path = redirect.split('?')[0]?.split('#')[0] ?? ''
  if (
    PUBLIC_RETURN_PREFIXES.includes(path) ||
    path === '/bible/' ||
    path === '/bible/browse' ||
    path === '/bible/search'
  ) {
    return redirect
  }
  return '/read'
}

export function AuthScreen() {
  const { user, isFirebaseConfigured, signInWithEmail, signUpWithEmail, signInWithGoogle, sendPasswordReset } =
    useAuth()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { mode?: 'signin' | 'signup'; redirect?: string }
  const requestedMode = search.mode
  const redirectTarget =
    search.redirect && search.redirect !== '/auth' && !search.redirect.startsWith('/auth?')
      ? search.redirect
      : '/read'
  const publicReturnHref = resolvePublicReturnHref(search.redirect)

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(
    () => requestedMode ?? getInitialAuthMode(),
  )
  const [prevRequestedMode, setPrevRequestedMode] = useState(requestedMode)
  if (prevRequestedMode !== requestedMode) {
    setPrevRequestedMode(requestedMode)
    if (requestedMode) {
      setMode(requestedMode)
    }
  }

  useEffect(() => {
    if (!isFirebaseConfigured || user) {
      void navigate({ href: redirectTarget, replace: true })
    }
  }, [isFirebaseConfigured, navigate, redirectTarget, user])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [acceptedPolicies, setAcceptedPolicies] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resetNotice, setResetNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setResetNotice(null)
    if (mode === 'reset') {
      setSubmitting(true)
      try {
        await sendPasswordReset(email)
        setResetNotice(
          `If an account exists for ${email.trim()}, a password reset email has been sent. Check your inbox or spam folder.`,
        )
      } catch (err) {
        const msg = formatAuthError(err, 'Could not send password reset email. Please try again.')
        if (msg) setError(msg)
      } finally {
        setSubmitting(false)
      }
      return
    }
    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
      if (!acceptedPolicies) {
        setError('Please agree to the Terms of Use and Privacy Policy to create an account.')
        return
      }
    }
    setSubmitting(true)
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password)
      } else {
        await signUpWithEmail(email, password)
      }
      markHasVisited()
    } catch (err) {
      const fallback =
        mode === 'signup'
          ? 'Unable to create account. Please try again.'
          : 'Unable to sign in. Please try again.'
      const msg = formatAuthError(err, fallback)
      if (msg) setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogle = async () => {
    setError(null)
    if (mode === 'signup' && !acceptedPolicies) {
      setError('Please agree to the Terms of Use and Privacy Policy to create an account.')
      return
    }
    setSubmitting(true)
    try {
      await signInWithGoogle()
      markHasVisited()
    } catch (err) {
      const msg = formatAuthError(err, 'Google sign-in failed. Please try again.')
      if (msg) setError(msg)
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
          <CardTitle className="text-lg">
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'signup'
                ? 'Create account'
                : 'Reset password'}
          </CardTitle>
          <CardDescription>
            {mode === 'signin'
              ? 'Sign in to sync your prayers and reading progress.'
              : mode === 'signup'
                ? 'Sign up to save your prayers and reading progress.'
                : 'Enter your email address and we’ll send you a link to reset your password.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <InputGroup>
              <Input
                type="email"
                placeholder="Email"
                aria-label="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="rounded-none border-0 bg-transparent focus-visible:border-transparent focus-visible:ring-0"
              />
              {mode !== 'reset' && (
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Password"
                    aria-label="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    className="rounded-none border-0 bg-transparent pr-10 focus-visible:border-transparent focus-visible:ring-0"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}
              {mode === 'signup' && (
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Confirm password"
                  aria-label="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="rounded-none border-0 bg-transparent focus-visible:border-transparent focus-visible:ring-0"
                />
              )}
            </InputGroup>

            {mode === 'signin' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  className="-mr-1.5 cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setMode('reset')
                    setPassword('')
                    setShowPassword(false)
                    setError(null)
                    setResetNotice(null)
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            {mode === 'signup' && (
              <div className="flex items-start gap-2.5 py-1 text-xs leading-relaxed text-muted-foreground">
                <Checkbox
                  id="accept-policies"
                  aria-labelledby="accept-policies-label"
                  checked={acceptedPolicies}
                  onCheckedChange={(checked) => setAcceptedPolicies(checked === true)}
                  className="mt-0.5 h-5 w-5"
                />
                <span id="accept-policies-label">
                  <label htmlFor="accept-policies" className="cursor-pointer">
                    I agree to the{' '}
                  </label>
                  <Link
                    to="/terms"
                    className="text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    Terms of Use
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/privacy"
                    className="text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    Privacy Policy
                  </Link>
                  .
                </span>
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}

            {resetNotice && (
              <p role="status" className="text-xs text-muted-foreground">
                {resetNotice}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
            </Button>
          </form>

          {mode === 'reset' ? (
            <p className="text-center text-xs text-muted-foreground">
              Remembered your password?{' '}
              <button
                type="button"
                className="cursor-pointer rounded-md px-1.5 py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setMode('signin')
                  setError(null)
                  setResetNotice(null)
                }}
              >
                Back to sign in
              </button>
            </p>
          ) : (
            <>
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
                  className="cursor-pointer rounded-md px-1.5 py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setMode(mode === 'signin' ? 'signup' : 'signin')
                    setConfirmPassword('')
                    setShowPassword(false)
                    setAcceptedPolicies(false)
                    setError(null)
                    setResetNotice(null)
                  }}
                >
                  {mode === 'signin' ? 'Sign up' : 'Sign in'}
                </button>
              </p>
            </>
          )}

          {mode === 'signin' && (
            <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
              By signing in, you agree to our{' '}
              <Link to="/terms" className="text-foreground underline underline-offset-4 hover:text-primary">
                Terms of Use
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-foreground underline underline-offset-4 hover:text-primary">
                Privacy Policy
              </Link>
              .
            </p>
          )}
        </CardContent>
      </Card>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-4 text-muted-foreground hover:text-foreground"
        onClick={() => {
          hapticTap()
          void navigate({ href: publicReturnHref })
        }}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Continue without signing in</span>
      </Button>
    </div>
  )
}

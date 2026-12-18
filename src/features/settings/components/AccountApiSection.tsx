import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Loader2, LogOut, RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { hapticTap } from '@/lib/haptics'
import { checkForAppUpdate } from '@/lib/pwaUpdate'

export function AccountApiSection() {
  const navigate = useNavigate()
  const { user, isFirebaseConfigured, signOut } = useAuth()
  const updateStatus = useAppUpdateStatus()
  const refreshingPwa = updateStatus === 'checking' || updateStatus === 'update-ready'
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSignOut = async () => {
    hapticTap()
    setError(null)
    setSigningOut(true)
    try {
      await signOut()
      void navigate({ to: '/read', replace: true })
    } catch {
      setError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  const handleCheckForUpdates = () => {
    hapticTap()
    if (refreshingPwa) return
    void checkForAppUpdate()
  }

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Account &amp; Sync</CardTitle>
        <CardDescription>Manage your cloud sync account, onboarding, and app updates.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {isFirebaseConfigured && user ? (
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs text-muted-foreground">Signed in as</p>
              <p className="truncate text-sm font-medium">{user.email ?? 'User'}</p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Running in local-only mode. Your preferences, prayers, and reflections are saved on this device.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            How your data is stored and protected:{' '}
            <Link to="/privacy" className="font-medium text-primary underline underline-offset-4">
              Privacy Policy
            </Link>
            .
          </p>
        </div>

        {(error || updateStatus === 'up-to-date' || updateStatus === 'error') && (
          <div className="space-y-1">
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            {updateStatus === 'up-to-date' && (
              <p className="text-xs text-muted-foreground">You’re up to date.</p>
            )}
            {updateStatus === 'error' && (
              <p role="alert" className="text-xs text-destructive">
                Could not check for updates.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              hapticTap()
              void navigate({ to: '/onboarding/welcome' })
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Launch Onboarding
          </Button>
          <Button
            type="button"
            variant={updateStatus === 'update-ready' ? 'default' : 'outline'}
            size="sm"
            disabled={refreshingPwa}
            onClick={handleCheckForUpdates}
          >
            {refreshingPwa ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {updateStatus === 'checking'
              ? 'Checking…'
              : updateStatus === 'update-ready'
                ? 'Updating…'
                : 'Check for Updates'}
          </Button>
          {isFirebaseConfigured && user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="sm:ml-auto"
            >
              {signingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              Sign Out
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

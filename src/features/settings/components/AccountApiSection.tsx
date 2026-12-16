import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Loader2, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'
import { hapticTap } from '@/lib/haptics'

export function AccountApiSection() {
  const navigate = useNavigate()
  const { user, isFirebaseConfigured, signOut } = useAuth()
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

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Account &amp; Sync</CardTitle>
        <CardDescription>Manage your cloud sync account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {isFirebaseConfigured && user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs text-muted-foreground">Signed in as</p>
              <p className="truncate text-sm font-medium">{user.email ?? 'User'}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              {signingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              Sign Out
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Running in local-only mode. Your preferences, prayers, and reflections are saved on this device.
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <p className="pt-1 text-xs text-muted-foreground">
          How your data is stored and protected:{' '}
          <Link to="/privacy" className="font-medium text-primary underline underline-offset-4">
            Privacy Policy
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  )
}

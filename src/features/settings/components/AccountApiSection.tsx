import { LogOut } from 'lucide-react'
import { EsvApiKeyForm } from '@/components/shared/EsvApiKeyForm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'
import { hapticTap } from '@/lib/haptics'

export function AccountApiSection() {
  const { user, isFirebaseConfigured, signOut } = useAuth()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Account &amp; API</CardTitle>
        <CardDescription>Manage your ESV API token and cloud sync account.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <EsvApiKeyForm variant="settings" />

        <div className="pt-5">
          {isFirebaseConfigured && user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs text-muted-foreground">Signed in as</p>
                <p className="truncate text-sm font-medium">{user.email ?? 'User'}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  void signOut()
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Running in local-only mode. Add your Firebase keys to <code className="text-[11px]">.env</code> to enable cloud sync and authentication.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

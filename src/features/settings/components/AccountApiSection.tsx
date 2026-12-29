import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  BookOpen,
  KeyRound,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { checkForAppUpdate } from '@/lib/pwaUpdate'

function formatResetError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : ''

  switch (code) {
    case 'auth/too-many-requests':
      return 'Too many reset attempts. Please wait a moment and try again.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    default:
      return 'Could not send password reset email. Please try again.'
  }
}

export function AccountApiSection() {
  const navigate = useNavigate()
  const { user, isFirebaseConfigured, sendPasswordReset, signOut } = useAuth()
  const { deviceCount, syncSettingsToAllDevices } = usePreferences()
  const { showToast } = useToast()
  const updateStatus = useAppUpdateStatus()
  const refreshingPwa = updateStatus === 'checking' || updateStatus === 'update-ready'
  const [signingOut, setSigningOut] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [syncingDevices, setSyncingDevices] = useState(false)
  const [syncedDevicesCount, setSyncedDevicesCount] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const hasPasswordProvider = Boolean(
    user?.providerData.some((provider) => provider.providerId === 'password'),
  )
  const canResetPassword = Boolean(isFirebaseConfigured && user?.email && hasPasswordProvider)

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

  const handlePasswordReset = async () => {
    if (!user?.email || sendingReset) return
    hapticTap()
    setError(null)
    setResetSent(false)
    setSendingReset(true)
    try {
      await sendPasswordReset(user.email)
      setResetSent(true)
      hapticSuccess()
    } catch (err) {
      setError(formatResetError(err))
    } finally {
      setSendingReset(false)
    }
  }

  const handleCheckForUpdates = () => {
    hapticTap()
    if (refreshingPwa) return
    void checkForAppUpdate()
  }

  const handleSyncAllDevices = async () => {
    if (!isFirebaseConfigured || !user || syncingDevices) return
    hapticTap()
    setError(null)
    setSyncedDevicesCount(null)
    setSyncingDevices(true)
    try {
      const count = await syncSettingsToAllDevices()
      setSyncedDevicesCount(count)
      hapticSuccess()
      showToast({
        message:
          count > 1
            ? `Synced settings across ${count} devices`
            : 'Synced current device settings to your account',
      })
    } catch {
      setError('Could not sync settings across devices. Please try again.')
    } finally {
      setSyncingDevices(false)
    }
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
            <div className="min-w-0 space-y-1">
              <div className="space-y-0.5">
                <p className="text-xs text-muted-foreground">Signed in as</p>
                <p className="truncate text-sm font-medium">{user.email ?? 'User'}</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Display and audio settings are saved per device{deviceCount > 1 ? ` (${deviceCount} registered devices)` : ''}. Reading plans, daily goals, and progress sync automatically across devices.
              </p>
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

        {(error ||
          resetSent ||
          syncedDevicesCount !== null ||
          updateStatus === 'up-to-date' ||
          updateStatus === 'error') && (
          <div className="space-y-1">
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            {syncedDevicesCount !== null && (
              <p role="status" className="text-xs text-muted-foreground">
                {syncedDevicesCount > 1
                  ? `This device’s settings have been synced across all ${syncedDevicesCount} devices.`
                  : 'This device’s settings have been synced as the default for all devices.'}
              </p>
            )}
            {resetSent && user?.email && (
              <p role="status" className="text-xs text-muted-foreground">
                Password reset email sent to <span className="font-medium text-foreground">{user.email}</span>. Check your inbox or spam folder.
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

        <div className="grid grid-cols-1 gap-2 border-t pt-4 min-[400px]:grid-cols-2">
          {isFirebaseConfigured && user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full min-[400px]:col-span-2"
              disabled={syncingDevices}
              onClick={() => void handleSyncAllDevices()}
            >
              {syncingDevices ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MonitorSmartphone className="h-3.5 w-3.5" />
              )}
              {syncingDevices ? 'Syncing Settings…' : 'Sync Settings Across All Devices'}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              hapticTap()
              void navigate({ to: '/onboarding/welcome' })
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Launch Onboarding
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => hapticTap()}
          >
            <Link to="/welcome">
              <BookOpen className="h-3.5 w-3.5" />
              Welcome Page
            </Link>
          </Button>
          <Button
            type="button"
            variant={updateStatus === 'update-ready' ? 'default' : 'outline'}
            size="sm"
            className="w-full"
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
          {canResetPassword && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              disabled={sendingReset}
              onClick={() => void handlePasswordReset()}
            >
              {sendingReset ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {sendingReset ? 'Sending…' : 'Reset Password'}
            </Button>
          )}
          {isFirebaseConfigured && user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className={
                canResetPassword
                  ? 'w-full hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive'
                  : 'w-full hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive min-[400px]:col-span-2'
              }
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

import { useEffect } from 'react'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { AppShell } from '@/components/layout/AppShell'
import { AmbientGradientBackdrop } from '@/components/shared/AmbientGradientBackdrop'
import { AppRefreshSplash } from '@/components/shared/AppRefreshSplash'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/contexts/auth-context'
import { ActiveDateProvider } from '@/contexts/ActiveDateContext'
import { PassageAudioProvider } from '@/contexts/PassageAudioContext'
import { TimersProvider } from '@/contexts/TimersContext'
import { AuthScreen } from '@/features/auth/components/AuthScreen'
import { clearAppRefreshingFlag, isAppRefreshingFlag } from '@/lib/pwaUpdate'

const PUBLIC_LEGAL_PATHS = new Set(['/privacy', '/terms', '/copyright'])

export function RootLayout() {
  const { user, loading, isFirebaseConfigured } = useAuth()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isUnauthenticated = isFirebaseConfigured && !user

  useEffect(() => {
    if (!loading && isUnauthenticated) {
      clearAppRefreshingFlag()
    }
  }, [loading, isUnauthenticated])

  if (loading) {
    return isAppRefreshingFlag() ? <AppRefreshSplash /> : <LoadingSpinner fullScreen />
  }

  if (isUnauthenticated) {
    if (PUBLIC_LEGAL_PATHS.has(pathname)) {
      return (
        <div className="relative isolate min-h-screen bg-background px-3 py-8 text-foreground pt-safe sm:px-4 sm:py-10">
          <AmbientGradientBackdrop variant="app" />
          <div className="mx-auto w-full max-w-2xl">
            <Outlet />
          </div>
        </div>
      )
    }
    return <AuthScreen />
  }

  return (
    <TimersProvider>
      <ActiveDateProvider>
        <PassageAudioProvider>
          <AppShell />
        </PassageAudioProvider>
      </ActiveDateProvider>
    </TimersProvider>
  )
}

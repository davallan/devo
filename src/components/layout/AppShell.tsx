import { useEffect } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { PrimaryNavTabs } from '@/components/layout/PrimaryNavTabs'
import { AmbientGradientBackdrop } from '@/components/shared/AmbientGradientBackdrop'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PullToUpdate } from '@/components/shared/PullToUpdate'
import { PwaInstallPrompt } from '@/components/shared/PwaInstallPrompt'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { AmbientAudioOverlay } from '@/features/bible/components/AmbientAudioOverlay'
import { isStandaloneFormRoute, saveFormReturnHref } from '@/lib/formReturn'
import { cn } from '@/lib/utils'

export function AppShell() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const href = useRouterState({ select: (s) => s.location.href })
  const { isPublicMode } = useAuth()
  const { onboardingCompleted, preferencesLoaded } = usePreferences()
  const isFormRoute = isStandaloneFormRoute(pathname)
  const isOnboardingRoute = pathname === '/onboarding' || pathname.startsWith('/onboarding/')
  const isBibleRoute = pathname === '/bible' || pathname.startsWith('/bible/')
  const isBibleReaderRoute = pathname === '/bible' || pathname === '/bible/'
  const isSettingsRoute = pathname === '/settings' || pathname.startsWith('/settings/')
  const hideFloatingNav =
    isPublicMode || isFormRoute || isOnboardingRoute || isBibleRoute || isSettingsRoute
  const needsOnboardingRedirect =
    !isPublicMode &&
    preferencesLoaded &&
    !onboardingCompleted &&
    !isOnboardingRoute &&
    pathname !== '/copyright' &&
    pathname !== '/privacy' &&
    pathname !== '/terms'

  useEffect(() => {
    if (needsOnboardingRedirect) {
      void navigate({ to: '/onboarding/welcome', replace: true })
    }
  }, [needsOnboardingRedirect, navigate])

  useEffect(() => {
    if (preferencesLoaded && !needsOnboardingRedirect && !isFormRoute && !isOnboardingRoute) {
      saveFormReturnHref(href)
    }
  }, [preferencesLoaded, needsOnboardingRedirect, isFormRoute, isOnboardingRoute, href])

  if (!preferencesLoaded || needsOnboardingRedirect) {
    return <LoadingSpinner fullScreen />
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      <PullToUpdate disabled={isFormRoute || isOnboardingRoute} />
      <AmbientGradientBackdrop variant="app" />
      {!isOnboardingRoute && (
        <div className={cn(isFormRoute && 'hidden sm:block')}>
          <AppHeader />
        </div>
      )}

      <main
        className={cn(
          'mx-auto w-full flex-1 px-3 pt-4 sm:px-4 sm:py-5',
          isBibleReaderRoute ? 'max-w-5xl' : 'max-w-2xl',
          isOnboardingRoute && 'flex flex-col',
          isOnboardingRoute
            ? 'pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-5'
            : hideFloatingNav
              ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-10'
              : 'pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:pb-10',
        )}
      >
        <div
          key={isOnboardingRoute ? '/onboarding' : pathname}
          className={cn(
            isOnboardingRoute && 'flex flex-1 flex-col',
            !isFormRoute && !isOnboardingRoute && 'animate-tab-enter',
          )}
        >
          {!isFormRoute && !isOnboardingRoute && !isBibleRoute && <PwaInstallPrompt />}
          <Outlet />
        </div>
      </main>

      {!hideFloatingNav && <PrimaryNavTabs variant="floating" />}
      <AmbientAudioOverlay />
    </div>
  )
}

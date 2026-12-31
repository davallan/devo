import { lazy, Suspense, useEffect, useState } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { PrimaryNavTabs } from '@/components/layout/PrimaryNavTabs'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PullToUpdate } from '@/components/shared/PullToUpdate'
import { PwaInstallPrompt } from '@/components/shared/PwaInstallPrompt'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { Toaster } from '@/contexts/ToastContext'
import { AmbientAudioOverlay } from '@/features/bible/components/AmbientAudioOverlay'
import { useVerseOfTheDay } from '@/features/bible/hooks/useVerseOfTheDay'
import {
  hasShownVerseOfTheDayForDate,
  markVerseOfTheDayShown,
  VERSE_OF_THE_DAY_OPEN_EVENT,
} from '@/features/bible/lib/verseOfTheDay'
import { isStandaloneFormRoute, saveFormReturnHref } from '@/lib/formReturn'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const LazyCommandPalette = lazy(() =>
  import('@/components/shared/CommandPalette').then((mod) => ({
    default: mod.CommandPalette,
  })),
)

const LazyVerseOfTheDayOverlay = lazy(() =>
  import('@/features/bible/components/VerseOfTheDayOverlay').then((mod) => ({
    default: mod.VerseOfTheDayOverlay,
  })),
)

export function AppShell() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const href = useRouterState({ select: (s) => s.location.href })
  const { isPublicMode } = useAuth()
  const { onboardingCompleted, preferencesLoaded } = usePreferences()
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [hasOpenedPalette, setHasOpenedPalette] = useState(false)
  const [verseOfTheDayOpen, setVerseOfTheDayOpen] = useState(false)
  const [hasOpenedVotd, setHasOpenedVotd] = useState(false)
  const isFormRoute = isStandaloneFormRoute(pathname)
  const isOnboardingRoute = pathname === '/onboarding' || pathname.startsWith('/onboarding/')
  const isWelcomeRoute = pathname === '/welcome' || pathname === '/welcome/'
  const isBibleRoute = pathname === '/bible' || pathname.startsWith('/bible/')
  const isBibleReaderRoute = pathname === '/bible' || pathname === '/bible/'
  const isBibleTimelineRoute = pathname === '/bible/timeline' || pathname === '/bible/timeline/'
  const isBibleGraphMapRoute =
    pathname === '/bible/graph' ||
    pathname === '/bible/graph/' ||
    pathname === '/bible/map' ||
    pathname === '/bible/map/'
  const isSettingsRoute = pathname === '/settings' || pathname.startsWith('/settings/')
  const isLegalRoute =
    pathname === '/copyright' || pathname === '/privacy' || pathname === '/terms'
  const commandPaletteActive = !isPublicMode && !isOnboardingRoute
  const verseOfTheDay = useVerseOfTheDay({
    resolveToday: verseOfTheDayOpen || hasOpenedVotd,
  })
  const canAutoShowVerseOfTheDay =
    !isPublicMode &&
    preferencesLoaded &&
    onboardingCompleted &&
    !isOnboardingRoute &&
    !isWelcomeRoute &&
    !isSettingsRoute &&
    !isFormRoute &&
    !isLegalRoute &&
    verseOfTheDay.isActive
  const hideFloatingNav =
    isFormRoute ||
    isOnboardingRoute ||
    isSettingsRoute ||
    isWelcomeRoute ||
    isBibleGraphMapRoute ||
    (isPublicMode && !isBibleRoute)
  const needsOnboardingRedirect =
    !isPublicMode &&
    preferencesLoaded &&
    !onboardingCompleted &&
    !isOnboardingRoute &&
    !isWelcomeRoute &&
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

  useEffect(() => {
    if (!commandPaletteActive) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setVerseOfTheDayOpen(false)
        setHasOpenedPalette(true)
        setCommandPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [commandPaletteActive])

  useEffect(() => {
    if (!canAutoShowVerseOfTheDay || commandPaletteOpen || verseOfTheDayOpen) return
    if (hasShownVerseOfTheDayForDate(verseOfTheDay.todayKey)) return
    const timer = window.setTimeout(() => {
      if (hasShownVerseOfTheDayForDate(verseOfTheDay.todayKey)) return
      markVerseOfTheDayShown(verseOfTheDay.todayKey)
      setHasOpenedVotd(true)
      setVerseOfTheDayOpen(true)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [
    canAutoShowVerseOfTheDay,
    commandPaletteOpen,
    verseOfTheDayOpen,
    verseOfTheDay.todayKey,
  ])

  useEffect(() => {
    const handleExternalOpen = () => {
      if (!verseOfTheDay.isActive) return
      setCommandPaletteOpen(false)
      setHasOpenedVotd(true)
      setVerseOfTheDayOpen(true)
    }
    window.addEventListener(VERSE_OF_THE_DAY_OPEN_EVENT, handleExternalOpen)
    return () => window.removeEventListener(VERSE_OF_THE_DAY_OPEN_EVENT, handleExternalOpen)
  }, [verseOfTheDay.isActive])

  useEffect(() => {
    if (!commandPaletteActive || hasOpenedPalette) return
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof idleWindow.requestIdleCallback === 'function') {
      const id = idleWindow.requestIdleCallback(() => setHasOpenedPalette(true), {
        timeout: 2000,
      })
      return () => idleWindow.cancelIdleCallback?.(id)
    }
    const timer = window.setTimeout(() => setHasOpenedPalette(true), 1200)
    return () => window.clearTimeout(timer)
  }, [commandPaletteActive, hasOpenedPalette])

  const handleOpenCommandPalette = () => {
    if (!commandPaletteActive) return
    hapticTap()
    setVerseOfTheDayOpen(false)
    setHasOpenedPalette(true)
    setCommandPaletteOpen(true)
  }

  const handleOpenVerseOfTheDay = () => {
    if (!verseOfTheDay.isActive) return
    markVerseOfTheDayShown(verseOfTheDay.todayKey)
    setCommandPaletteOpen(false)
    setHasOpenedVotd(true)
    setVerseOfTheDayOpen(true)
  }

  if (!preferencesLoaded || needsOnboardingRedirect) {
    return <LoadingSpinner fullScreen />
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <div
        className={cn(
          'flex min-h-dvh flex-1 flex-col transition-opacity ease-out motion-reduce:transition-none motion-reduce:delay-0',
          verseOfTheDayOpen
            ? 'pointer-events-none opacity-0 duration-100 delay-0'
            : commandPaletteOpen
              ? 'pointer-events-none opacity-0 duration-100 delay-0 sm:pointer-events-auto sm:opacity-100'
              : 'opacity-100 duration-150 delay-100',
        )}
      >
        <PullToUpdate disabled={isFormRoute || isOnboardingRoute || isBibleGraphMapRoute} />
        {!isOnboardingRoute && (
          <div className={cn(isFormRoute && 'hidden sm:block')}>
            <AppHeader
              onOpenCommandPalette={
                commandPaletteActive && !isBibleGraphMapRoute
                  ? handleOpenCommandPalette
                  : undefined
              }
              hideNav={isBibleGraphMapRoute}
              hideCommandPaletteOnMobile={!hideFloatingNav && commandPaletteActive}
            />
          </div>
        )}

        <main
          className={cn(
            'mx-auto w-full flex-1 px-3 pt-4 sm:px-4 sm:py-5',
            isBibleGraphMapRoute
              ? 'max-w-6xl'
              : isBibleReaderRoute
                ? 'max-w-5xl'
                : isBibleTimelineRoute
                  ? 'max-w-4xl'
                  : isWelcomeRoute
                    ? 'max-w-3xl'
                    : 'max-w-2xl',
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
              !isFormRoute && !isOnboardingRoute && !isBibleGraphMapRoute && 'animate-tab-enter',
            )}
          >
            {!isFormRoute && !isOnboardingRoute && !isBibleRoute && !isWelcomeRoute && (
              <PwaInstallPrompt />
            )}
            <Outlet />
          </div>
        </main>

        {!hideFloatingNav && (
          <PrimaryNavTabs
            mode={isBibleRoute ? 'bible' : 'devo'}
            variant="floating"
            onOpenCommandPalette={commandPaletteActive ? handleOpenCommandPalette : undefined}
          />
        )}
      </div>
      {commandPaletteActive && hasOpenedPalette && (
        <Suspense fallback={null}>
          <LazyCommandPalette
            open={commandPaletteOpen}
            onOpenChange={setCommandPaletteOpen}
            onOpenVerseOfTheDay={verseOfTheDay.isActive ? handleOpenVerseOfTheDay : undefined}
          />
        </Suspense>
      )}
      {hasOpenedVotd && (
        <Suspense fallback={null}>
          <LazyVerseOfTheDayOverlay
            open={verseOfTheDayOpen}
            onOpenChange={setVerseOfTheDayOpen}
            verse={verseOfTheDay.todayVerse}
            loading={verseOfTheDay.isLoadingVerse}
            error={verseOfTheDay.verseError}
          />
        </Suspense>
      )}
      <Toaster hasFloatingNav={!hideFloatingNav} />
      <AmbientAudioOverlay />
    </div>
  )
}

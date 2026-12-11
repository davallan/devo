import { Outlet, useRouterState } from '@tanstack/react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { MobileNavBar } from '@/components/layout/MobileNavBar'
import { cn } from '@/lib/utils'

function isStandaloneFormRoute(pathname: string): boolean {
  return (
    pathname === '/pray/new' ||
    pathname === '/reflect/edit' ||
    /^\/pray\/[^/]+\/edit$/.test(pathname)
  )
}

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isReadRoute = pathname === '/read' || pathname.startsWith('/read/')
  const isFormRoute = isStandaloneFormRoute(pathname)
  const isOnboardingRoute = pathname === '/onboarding' || pathname.startsWith('/onboarding/')

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      {!isOnboardingRoute && (
        <div className={cn(isFormRoute && 'hidden sm:block')}>
          <AppHeader />
        </div>
      )}

      <main
        className={cn(
          'mx-auto w-full max-w-2xl flex-1 px-3 pt-4 sm:px-4 sm:py-5 sm:pb-10',
          isOnboardingRoute
            ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'
            : isReadRoute
              ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]'
              : 'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]',
        )}
      >
        <div key={pathname} className={cn(!isFormRoute && !isOnboardingRoute && 'animate-tab-enter')}>
          <Outlet />
        </div>
      </main>

      {!isFormRoute && !isOnboardingRoute && <MobileNavBar />}
    </div>
  )
}

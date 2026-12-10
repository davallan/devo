import { Outlet, useRouterState } from '@tanstack/react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { MobileNavBar } from '@/components/layout/MobileNavBar'
import { cn } from '@/lib/utils'

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isReadRoute = pathname === '/read' || pathname.startsWith('/read/')

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      <AppHeader />

      <main
        className={cn(
          'mx-auto w-full max-w-2xl flex-1 px-3 pt-4 sm:px-4 sm:py-5 sm:pb-10',
          isReadRoute
            ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]'
            : 'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]',
        )}
      >
        <div key={pathname} className="animate-tab-enter">
          <Outlet />
        </div>
      </main>

      <MobileNavBar />
    </div>
  )
}

import { Link, useCanGoBack, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { BookMarked, Settings } from 'lucide-react'
import { PrimaryNavTabs } from '@/components/layout/PrimaryNavTabs'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { useTimers } from '@/contexts/timers-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function AppHeader() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { timers, activeTimerTab, isTimerActive, goalSeconds } = useTimers()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const readSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}

  const isBible = pathname === '/bible' || pathname.startsWith('/bible/')
  const isSettings = pathname === '/settings' || pathname.startsWith('/settings/')
  const activeSeconds = activeTimerTab ? timers[activeTimerTab] : 0

  const handleBibleToggle = () => {
    hapticTap()
    if (isBible) {
      if (canGoBack) {
        router.history.back()
      } else {
        void navigate({ to: '/read' })
      }
    } else {
      void navigate({ to: '/bible' })
    }
  }

  const handleSettingsToggle = () => {
    hapticTap()
    if (isSettings) {
      if (canGoBack) {
        router.history.back()
      } else {
        void navigate({ to: '/read' })
      }
    } else {
      void navigate({ to: '/settings' })
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md pt-safe">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
        <Link
          to="/read"
          search={readSearch}
          onClick={() => hapticTap()}
          className="flex items-center gap-2"
        >
          <DevoLogo className="h-7 w-7" />
          <span className="font-serif text-lg font-semibold tracking-tight">Devo</span>
        </Link>

        <PrimaryNavTabs variant="header" />

        <div className="flex items-center gap-1">
          <Button
            variant={isBible ? 'secondary' : 'ghost'}
            size="icon"
            className="group"
            onClick={handleBibleToggle}
            aria-label={isBible ? 'Close Bible' : 'Open Bible'}
          >
            <BookMarked
              className={cn(
                'h-5 w-5 transition-opacity',
                isBible ? 'opacity-100' : 'opacity-65 group-hover:opacity-100',
              )}
            />
          </Button>

          <Button
            variant={isSettings ? 'secondary' : 'ghost'}
            size="icon"
            className="group"
            onClick={handleSettingsToggle}
            aria-label={isSettings ? 'Close settings' : 'Open settings'}
          >
            <Settings
              className={cn(
                'h-5 w-5 transition-opacity',
                isSettings ? 'opacity-100' : 'opacity-65 group-hover:opacity-100',
              )}
            />
          </Button>
        </div>
      </div>

      {/* Subtle daily tab timer progress bar along header bottom border */}
      {isTimerActive && activeTimerTab && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          aria-hidden="true"
        >
          <div
            className={cn(
              'h-full transition-[width] duration-1000 ease-linear',
              activeSeconds >= goalSeconds ? 'bg-primary' : 'bg-primary/60',
            )}
            style={{
              width: `${Math.min(100, (activeSeconds / goalSeconds) * 100)}%`,
            }}
          />
        </div>
      )}
    </header>
  )
}

import { Link, useCanGoBack, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { Settings } from 'lucide-react'
import { PRIMARY_NAV_ITEMS } from '@/components/layout/navItems'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { useTimers } from '@/contexts/timers-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function AppHeader() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { timers, activeTimerTab, isTimerActive, goalSeconds } = useTimers()

  const isSettings = pathname === '/settings' || pathname.startsWith('/settings/')
  const activeSeconds = activeTimerTab ? timers[activeTimerTab] : 0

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
          onClick={() => hapticTap()}
          className="flex items-center gap-2"
        >
          <DevoLogo className="h-7 w-7 text-primary" />
          <span className="font-serif text-lg font-semibold tracking-tight">Devo</span>
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1 rounded-lg bg-muted p-1 sm:flex">
          {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              onClick={() => hapticTap()}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors"
              activeProps={{ className: 'bg-background text-foreground shadow-xs' }}
              inactiveProps={{ className: 'text-muted-foreground hover:text-foreground' }}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          ))}
        </nav>

        <Button
          variant={isSettings ? 'secondary' : 'ghost'}
          size="icon"
          onClick={handleSettingsToggle}
          aria-label={isSettings ? 'Close settings' : 'Open settings'}
        >
          <Settings className="h-5 w-5" />
        </Button>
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

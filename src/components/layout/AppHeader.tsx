import { useEffect, useRef, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { BookMarked, CheckCircle2, Menu, Settings } from 'lucide-react'
import { PrimaryNavTabs } from '@/components/layout/PrimaryNavTabs'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { useTimers } from '@/contexts/timers-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const PROGRESS_RINGS = [
  { id: 'read', label: 'Read', ringLabel: 'Outer', radius: 12.2 },
  { id: 'reflect', label: 'Reflect', ringLabel: 'Middle', radius: 8.4 },
  { id: 'pray', label: 'Pray', ringLabel: 'Inner', radius: 4.6 },
] as const

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function AppHeader() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { timers, activeTimerTab, isTimerActive, goalSeconds } = useTimers()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const readSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}

  const isBible = pathname === '/bible' || pathname.startsWith('/bible/')
  const isSettings = pathname === '/settings' || pathname.startsWith('/settings/')

  const [menuOpen, setMenuOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const menuContainerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const progressContainerRef = useRef<HTMLDivElement | null>(null)
  const progressTriggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!menuOpen && !progressOpen) return

    const handlePointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return
      if (menuOpen && menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
      if (
        progressOpen &&
        progressContainerRef.current &&
        !progressContainerRef.current.contains(e.target)
      ) {
        setProgressOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menuOpen) {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
      if (progressOpen) {
        setProgressOpen(false)
        progressTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, progressOpen])

  const completedCount = PROGRESS_RINGS.filter(({ id }) => timers[id] >= goalSeconds).length

  const progressSummary = PROGRESS_RINGS.map(({ id, label }) => {
    const pct = goalSeconds > 0 ? Math.min(100, Math.round((timers[id] / goalSeconds) * 100)) : 0
    return `${label} ${pct}%`
  }).join(', ')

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

        <div className="flex items-center gap-1.5">
          <div ref={progressContainerRef} className="relative">
            <button
              ref={progressTriggerRef}
              type="button"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                hapticTap()
                setMenuOpen(false)
                setProgressOpen((prev) => !prev)
              }}
              aria-label={`Daily progress: ${progressSummary}`}
              aria-haspopup="dialog"
              aria-expanded={progressOpen}
            >
              <svg viewBox="0 0 28 28" className="h-7 w-7 -rotate-90" aria-hidden="true">
                {PROGRESS_RINGS.map(({ id, radius }) => {
                  const circumference = 2 * Math.PI * radius
                  const ratio =
                    goalSeconds > 0 ? Math.min(1, Math.max(0, timers[id] / goalSeconds)) : 0
                  const filledLength = circumference * ratio
                  const isDone = ratio >= 1
                  const isCurrent = isTimerActive && activeTimerTab === id
                  return (
                    <g key={id}>
                      <circle
                        cx={14}
                        cy={14}
                        r={radius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        className="text-muted-foreground/20"
                      />
                      {filledLength > 0 && (
                        <circle
                          cx={14}
                          cy={14}
                          r={radius}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeDasharray={`${filledLength} ${circumference}`}
                          className={cn(
                            'transition-[stroke-dasharray] duration-500',
                            isDone || isCurrent ? 'text-primary' : 'text-primary/70',
                          )}
                        />
                      )}
                    </g>
                  )
                })}
              </svg>
            </button>

            {progressOpen && (
              <div
                role="dialog"
                aria-label="Daily practice progress"
                className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border bg-popover p-3.5 text-popover-foreground shadow-lg"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="font-serif text-sm font-semibold">Today’s Practice</span>
                  <span className="text-xs text-muted-foreground">
                    {completedCount}/3 complete
                  </span>
                </div>

                <div className="space-y-2.5">
                  {PROGRESS_RINGS.map(({ id, label, ringLabel }) => {
                    const seconds = Math.min(timers[id], goalSeconds)
                    const pct =
                      goalSeconds > 0
                        ? Math.min(100, Math.round((timers[id] / goalSeconds) * 100))
                        : 0
                    const isDone = timers[id] >= goalSeconds
                    const isCurrent = isTimerActive && activeTimerTab === id
                    return (
                      <div key={id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 font-medium">
                            <span>{label}</span>
                            <span className="text-[11px] font-normal text-muted-foreground">
                              · {ringLabel}
                            </span>
                            {isDone && (
                              <CheckCircle2
                                className="h-3.5 w-3.5 text-primary"
                                aria-label="Goal met"
                              />
                            )}
                          </span>
                          <span className="tabular-nums text-muted-foreground">
                            {formatTimer(seconds)} / {formatTimer(goalSeconds)}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-500',
                              isDone || isCurrent ? 'bg-primary' : 'bg-primary/70',
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="mt-3 border-t pt-2.5 text-[11px] text-muted-foreground">
                  Tracks active time on each tab.
                </div>
              </div>
            )}
          </div>

          <div ref={menuContainerRef} className="relative">
            <Button
              ref={triggerRef}
              type="button"
              variant={isBible || isSettings ? 'secondary' : 'ghost'}
              size="icon"
              className="group"
              onClick={() => {
                hapticTap()
                setProgressOpen(false)
                setMenuOpen((prev) => !prev)
              }}
              aria-label="Open menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <Menu
                className={cn(
                  'h-5 w-5 transition-opacity',
                  menuOpen || isBible || isSettings
                    ? 'opacity-100'
                    : 'opacity-65 group-hover:opacity-100',
                )}
              />
            </Button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="More navigation"
                className="absolute right-0 top-full z-40 mt-2 w-48 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
              >
                <Link
                  to="/bible"
                  role="menuitem"
                  onClick={() => {
                    hapticTap()
                    setMenuOpen(false)
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                    isBible && 'bg-accent/70 font-medium text-primary',
                  )}
                >
                  <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Bible</span>
                </Link>

                <Link
                  to="/settings"
                  role="menuitem"
                  onClick={() => {
                    hapticTap()
                    setMenuOpen(false)
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                    isSettings && 'bg-accent/70 font-medium text-primary',
                  )}
                >
                  <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Settings</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

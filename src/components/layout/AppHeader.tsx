import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  Bookmark,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronsUpDown,
  Command,
  Feather,
  HeartHandshake,
  Highlighter,
  History,
  Menu,
  NotebookPen,
  Settings,
} from 'lucide-react'
import { PrimaryNavTabs } from '@/components/layout/PrimaryNavTabs'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { useAuth } from '@/contexts/auth-context'
import { useTimers } from '@/contexts/timers-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const PROGRESS_RINGS = [
  {
    id: 'read',
    label: 'Read',
    icon: BookOpen,
    d: 'M 13 10.46 A 4 4 0 0 1 11 11 L 5 11 A 4 4 0 0 1 5 3 L 11 3 A 4 4 0 0 1 13 10.46',
    maskId: 'chain-mask-read',
  },
  {
    id: 'reflect',
    label: 'Reflect',
    icon: NotebookPen,
    d: 'M 13 3.54 A 4 4 0 0 1 15 3 L 21 3 A 4 4 0 0 1 21 11 L 15 11 A 4 4 0 0 1 13 3.54',
    maskId: 'chain-mask-reflect',
  },
  {
    id: 'pray',
    label: 'Pray',
    icon: HeartHandshake,
    d: 'M 23 3.54 A 4 4 0 0 1 25 3 L 31 3 A 4 4 0 0 1 31 11 L 25 11 A 4 4 0 0 1 23 3.54',
    maskId: 'chain-mask-pray',
  },
] as const

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface ProgressSummaryContentProps {
  timers: Record<'read' | 'reflect' | 'pray', number>
  goalSeconds: number
  activeTimerTab: 'read' | 'reflect' | 'pray' | null
  isTimerActive: boolean
  completedCount: number
  layout?: 'popover' | 'popdown'
}

function ProgressSummaryContent({
  timers,
  goalSeconds,
  activeTimerTab,
  isTimerActive,
  completedCount,
  layout = 'popover',
}: ProgressSummaryContentProps) {
  const isPopdown = layout === 'popdown'

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-serif text-base font-semibold tracking-tight">Today’s Practice</span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums whitespace-nowrap',
            completedCount > 0
              ? 'bg-primary/15 text-primary'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {completedCount}/3 complete
        </span>
      </div>

      <div
        className={cn(
          isPopdown
            ? 'grid grid-cols-1 gap-2 min-[340px]:grid-cols-3 min-[340px]:gap-1.5 min-[400px]:gap-2'
            : 'flex flex-col gap-2',
        )}
      >
        {PROGRESS_RINGS.map(({ id, label, icon: Icon }) => {
          const seconds = Math.min(timers[id], goalSeconds)
          const pct =
            goalSeconds > 0 ? Math.min(100, Math.round((timers[id] / goalSeconds) * 100)) : 0
          const isDone = timers[id] >= goalSeconds
          const isCurrent = isTimerActive && activeTimerTab === id
          return (
            <div
              key={id}
              className={cn(
                'min-w-0 space-y-2 rounded-xl border px-3 py-2.5 transition-colors',
                isPopdown && 'min-[340px]:px-2 min-[400px]:px-2.5',
                isDone || isCurrent
                  ? 'border-primary/25 bg-primary/[0.06]'
                  : 'border-border/60 bg-background/50',
              )}
            >
              <div
                className={cn(
                  'flex justify-between gap-2 text-xs',
                  isPopdown
                    ? 'items-center min-[340px]:flex-col min-[340px]:items-start min-[340px]:gap-1'
                    : 'items-center',
                )}
              >
                <span
                  className={cn(
                    'flex items-center gap-2 whitespace-nowrap font-medium',
                    isPopdown && 'min-[340px]:gap-1 min-[400px]:gap-1.5',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
                      isPopdown && 'min-[340px]:h-[18px] min-[340px]:w-[18px] min-[400px]:h-5 min-[400px]:w-5',
                      isDone || isCurrent
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-3.5 w-3.5',
                        isPopdown && 'min-[340px]:h-3 min-[340px]:w-3 min-[400px]:h-3.5 min-[400px]:w-3.5',
                      )}
                      aria-hidden="true"
                    />
                  </span>
                  <span>{label}</span>
                  {isCurrent && !isDone && (
                    <span
                      aria-label="Active"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary animate-pulse"
                    />
                  )}
                  {isDone && (
                    <CheckCircle2
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 text-primary',
                        isPopdown && 'min-[340px]:h-3 min-[340px]:w-3 min-[400px]:h-3.5 min-[400px]:w-3.5',
                      )}
                      aria-label="Goal met"
                    />
                  )}
                </span>
                <span
                  className={cn(
                    'whitespace-nowrap tabular-nums text-muted-foreground',
                    isPopdown && 'min-[340px]:text-[11px]',
                  )}
                >
                  {formatTimer(seconds)} <span className="opacity-50">/</span>{' '}
                  {formatTimer(goalSeconds)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted/90">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-500',
                    isDone || isCurrent ? 'bg-primary' : 'bg-primary/65',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>

      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        Tracks active time on each tab
      </p>
    </>
  )
}

interface AppHeaderProps {
  onOpenCommandPalette?: () => void
  hideCommandPaletteOnMobile?: boolean
}

export function AppHeader({
  onOpenCommandPalette,
  hideCommandPaletteOnMobile = false,
}: AppHeaderProps = {}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const href = useRouterState({ select: (s) => s.location.href })
  const { isPublicMode } = useAuth()
  const { timers, activeTimerTab, isTimerActive, goalSeconds } = useTimers()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const readSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const authRedirect = href && href !== '/auth' && !href.startsWith('/auth?') ? href : undefined

  const isBibleRoot = pathname === '/bible' || pathname === '/bible/'
  const isReadRoot = pathname === '/read' || pathname === '/read/'
  const isBible = isBibleRoot || pathname.startsWith('/bible/')
  const isDevo =
    isReadRoot ||
    pathname.startsWith('/read/') ||
    pathname === '/reflect' ||
    pathname.startsWith('/reflect/') ||
    pathname === '/pray' ||
    pathname.startsWith('/pray/')
  const isBibleStudy =
    pathname === '/bible/bookmarks' ||
    pathname === '/bible/highlights' ||
    pathname === '/bible/notes' ||
    pathname === '/bible/history'
  const isSettings = pathname === '/settings' || pathname.startsWith('/settings/')
  const isMenuRoute = isBibleStudy || isSettings

  const [lastFeature, setLastFeature] = useState<'devo' | 'bible'>(() =>
    isBible ? 'bible' : 'devo',
  )
  if (isBible && lastFeature !== 'bible') {
    setLastFeature('bible')
  } else if (isDevo && lastFeature !== 'devo') {
    setLastFeature('devo')
  }

  const displayedFeature: 'devo' | 'bible' = isBible ? 'bible' : isDevo ? 'devo' : lastFeature
  const showBibleBrand = displayedFeature === 'bible'
  const isSwappableRoute = isBibleRoot || isReadRoot
  const logoTargetIsRead = isSwappableRoute ? isBibleRoot : !showBibleBrand

  const [menuOpen, setMenuOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const isProgressOpen = progressOpen && !isBible && !isPublicMode
  const menuContainerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const progressContainerRef = useRef<HTMLDivElement | null>(null)
  const mobileProgressRef = useRef<HTMLDivElement | null>(null)
  const progressTriggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!menuOpen && !isProgressOpen) return

    const handleDocumentPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return
      if (menuOpen && menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
      const insideProgressPopover = progressContainerRef.current?.contains(e.target) ?? false
      const insideMobileProgress = mobileProgressRef.current?.contains(e.target) ?? false
      if (isProgressOpen && !insideProgressPopover && !insideMobileProgress) {
        setProgressOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menuOpen) {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
      if (isProgressOpen) {
        setProgressOpen(false)
        progressTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handleDocumentPointerDown, true)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, isProgressOpen])

  const completedCount = PROGRESS_RINGS.filter(({ id }) => timers[id] >= goalSeconds).length

  const progressSummary = PROGRESS_RINGS.map(({ id, label }) => {
    const pct = goalSeconds > 0 ? Math.min(100, Math.round((timers[id] / goalSeconds) * 100)) : 0
    return `${label} ${pct}%`
  }).join(', ')

  const modeSwitcherClassName =
    'group -ml-2 flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  const modeSwitcherContent = (
    <>
      {showBibleBrand ? (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
        </span>
      ) : (
        <DevoLogo className="h-7 w-7 shrink-0" />
      )}
      <span className="font-serif text-lg font-semibold tracking-tight">
        {showBibleBrand ? 'Bible' : 'Devo'}
      </span>
      {isSwappableRoute && (
        <ChevronsUpDown
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-foreground"
          aria-hidden="true"
        />
      )}
    </>
  )

  return (
    <header className="relative z-40 pt-safe">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
        {logoTargetIsRead ? (
          <Link
            to="/read"
            search={readSearch}
            onClick={() => hapticTap()}
            aria-label={
              isSwappableRoute
                ? 'Bible mode — switch to Devo daily practice'
                : 'Return to Devo daily reading'
            }
            title={isSwappableRoute ? 'Switch to Devo' : 'Back to Devo'}
            className={modeSwitcherClassName}
          >
            {modeSwitcherContent}
          </Link>
        ) : (
          <Link
            to="/bible"
            onClick={() => hapticTap()}
            aria-label={
              isSwappableRoute
                ? 'Devo mode — switch to Bible reader'
                : 'Return to Bible reader'
            }
            title={isSwappableRoute ? 'Switch to Bible' : 'Back to Bible'}
            className={modeSwitcherClassName}
          >
            {modeSwitcherContent}
          </Link>
        )}

        {(showBibleBrand || !isPublicMode) && (
          <PrimaryNavTabs mode={displayedFeature} variant="header" />
        )}

        <div className="flex items-center gap-1.5">
          {isPublicMode ? (
            <>
              <Button asChild variant="ghost" size="sm" onClick={() => hapticTap()}>
                <Link to="/auth" search={{ mode: 'signin', redirect: authRedirect }}>
                  Sign in
                </Link>
              </Button>
              <Button asChild size="sm" onClick={() => hapticTap()}>
                <Link to="/auth" search={{ mode: 'signup', redirect: authRedirect }}>
                  Sign up
                </Link>
              </Button>
            </>
          ) : (
            <>
              {!isBible && (
            <div ref={progressContainerRef} className="relative">
              <button
                ref={progressTriggerRef}
                type="button"
                className="flex h-9 w-14 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  hapticTap()
                  setMenuOpen(false)
                  setProgressOpen((prev) => !prev)
                }}
                aria-label={`Daily progress: ${progressSummary}`}
                aria-haspopup="dialog"
                aria-expanded={isProgressOpen}
              >
                <svg viewBox="0 0 36 14" className="h-[21px] w-[54px]" aria-hidden="true">
                  <defs>
                    <mask id="chain-mask-read" maskUnits="userSpaceOnUse">
                      <rect x={0} y={0} width={36} height={14} fill="white" />
                      <path
                        d="M 16.5 11 L 15 11 A 4 4 0 0 1 11.54 9"
                        fill="none"
                        stroke="black"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    </mask>
                    <mask id="chain-mask-reflect" maskUnits="userSpaceOnUse">
                      <rect x={0} y={0} width={36} height={14} fill="white" />
                      <path
                        d="M 9.5 3 L 11 3 A 4 4 0 0 1 14.46 5"
                        fill="none"
                        stroke="black"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                      <path
                        d="M 26.5 11 L 25 11 A 4 4 0 0 1 21.54 9"
                        fill="none"
                        stroke="black"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    </mask>
                    <mask id="chain-mask-pray" maskUnits="userSpaceOnUse">
                      <rect x={0} y={0} width={36} height={14} fill="white" />
                      <path
                        d="M 19.5 3 L 21 3 A 4 4 0 0 1 24.46 5"
                        fill="none"
                        stroke="black"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    </mask>
                  </defs>

                  {PROGRESS_RINGS.map(({ id, d, maskId }) => {
                    const pct =
                      goalSeconds > 0
                        ? Math.min(100, Math.max(0, (timers[id] / goalSeconds) * 100))
                        : 0
                    const isDone = pct >= 100
                    const isRelevant = activeTimerTab === id
                    const isCurrent = isTimerActive && isRelevant
                    return (
                      <g key={id} mask={`url(#${maskId})`}>
                        <path
                          d={d}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.55}
                          className={
                            isCurrent && !isDone ? 'text-primary/20' : 'text-muted-foreground/20'
                          }
                        />
                        {isCurrent && !isDone && (
                          <path
                            d={d}
                            pathLength={100}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.55}
                            strokeLinecap="round"
                            strokeDasharray="18 82"
                            className="animate-chain-recording text-primary"
                          />
                        )}
                        {pct > 0 && (
                          <path
                            key={isRelevant ? `${id}:${pathname}` : id}
                            d={d}
                            pathLength={100}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.55}
                            strokeLinecap="round"
                            strokeDasharray={`${pct} 100`}
                            style={{ '--chain-pct': String(pct) } as React.CSSProperties}
                            className={cn(
                              'transition-[stroke-dasharray] duration-500',
                              isRelevant && 'animate-chain-fill',
                              isDone || isCurrent ? 'text-primary' : 'text-primary/70',
                            )}
                          />
                        )}
                      </g>
                    )
                  })}
                </svg>
              </button>

              <div
                role="dialog"
                aria-label="Daily practice progress"
                aria-hidden={!isProgressOpen}
                className={cn(
                  'absolute right-0 top-full z-40 mt-2 hidden w-72 origin-top-right rounded-2xl border border-border/80 bg-popover/95 p-4 text-popover-foreground shadow-xl ring-1 ring-black/5 backdrop-blur-md transition-[opacity,transform] duration-150 ease-out dark:ring-white/10 sm:block',
                  isProgressOpen
                    ? 'translate-y-0 scale-100 opacity-100'
                    : 'pointer-events-none -translate-y-1 scale-95 opacity-0',
                )}
              >
                <ProgressSummaryContent
                  timers={timers}
                  goalSeconds={goalSeconds}
                  activeTimerTab={activeTimerTab}
                  isTimerActive={isTimerActive}
                  completedCount={completedCount}
                />
              </div>
            </div>
          )}

          {onOpenCommandPalette && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn('group', hideCommandPaletteOnMobile && 'hidden sm:inline-flex')}
              onClick={() => {
                setMenuOpen(false)
                setProgressOpen(false)
                onOpenCommandPalette()
              }}
              aria-label="Open command palette"
              title="Command palette (⌘K)"
            >
              <Command className="h-4 w-4 opacity-65 transition-opacity group-hover:opacity-100" />
            </Button>
          )}

          <div ref={menuContainerRef} className="relative">
            <Button
              ref={triggerRef}
              type="button"
              variant={isMenuRoute ? 'secondary' : 'ghost'}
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
                  menuOpen || isMenuRoute
                    ? 'opacity-100'
                    : 'opacity-65 group-hover:opacity-100',
                )}
              />
            </Button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="More navigation"
                className="absolute right-0 top-full z-40 mt-2 w-52 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
              >
                {showBibleBrand ? (
                  <>
                    <Link
                      to="/read"
                      search={readSearch}
                      role="menuitem"
                      onClick={() => {
                        hapticTap()
                        setMenuOpen(false)
                      }}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Today</span>
                    </Link>

                    <div className="my-1 border-t border-border/70" role="separator" />
                    <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Study
                    </p>

                    <Link
                      to="/bible/bookmarks"
                      role="menuitem"
                      onClick={() => {
                        hapticTap()
                        setMenuOpen(false)
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                        pathname === '/bible/bookmarks' && 'bg-accent/70 font-medium text-primary',
                      )}
                    >
                      <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Bookmarks</span>
                    </Link>

                    <Link
                      to="/bible/highlights"
                      role="menuitem"
                      onClick={() => {
                        hapticTap()
                        setMenuOpen(false)
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                        pathname === '/bible/highlights' && 'bg-accent/70 font-medium text-primary',
                      )}
                    >
                      <Highlighter className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Highlights</span>
                    </Link>

                    <Link
                      to="/bible/notes"
                      role="menuitem"
                      onClick={() => {
                        hapticTap()
                        setMenuOpen(false)
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                        pathname === '/bible/notes' && 'bg-accent/70 font-medium text-primary',
                      )}
                    >
                      <Feather className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Margin Notes</span>
                    </Link>

                    <Link
                      to="/bible/history"
                      role="menuitem"
                      onClick={() => {
                        hapticTap()
                        setMenuOpen(false)
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                        pathname === '/bible/history' && 'bg-accent/70 font-medium text-primary',
                      )}
                    >
                      <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Reading History</span>
                    </Link>
                  </>
                ) : (
                  <Link
                    to="/bible"
                    role="menuitem"
                    onClick={() => {
                      hapticTap()
                      setMenuOpen(false)
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Bible</span>
                  </Link>
                )}

                <div className="my-1 border-t border-border/70" role="separator" />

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
            </>
          )}
        </div>
      </div>

      {!isBible && !isPublicMode && (
        <div
          ref={mobileProgressRef}
          role="region"
          aria-label="Daily practice progress"
          aria-hidden={!isProgressOpen}
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-200 ease-out sm:hidden',
            isProgressOpen
              ? 'grid-rows-[1fr] opacity-100'
              : 'pointer-events-none grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="overflow-hidden">
            <div className="border-t border-border/60 px-4 pb-3.5 pt-2.5">
              <div className="mx-auto max-w-2xl">
                <ProgressSummaryContent
                  timers={timers}
                  goalSeconds={goalSeconds}
                  activeTimerTab={activeTimerTab}
                  isTimerActive={isTimerActive}
                  completedCount={completedCount}
                  layout="popdown"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}

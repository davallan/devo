import { Link, useRouterState } from '@tanstack/react-router'
import {
  BookOpen,
  Command,
  HeartHandshake,
  Library,
  Loader2,
  NotebookPen,
  Pause,
  Play,
  Search,
} from 'lucide-react'
import { AudioPlayingIndicator } from '@/components/shared/AudioPlayingIndicator'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { useActiveDate } from '@/contexts/active-date-context'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export type PrimaryNavMode = 'devo' | 'bible'

type DevoNavPath = '/read' | '/reflect' | '/pray'
type BibleNavPath = '/bible' | '/bible/browse' | '/bible/search'

const DEVO_NAV_ITEMS: ReadonlyArray<SegmentedControlOption<DevoNavPath>> = [
  { value: '/read', label: 'Read', icon: BookOpen },
  { value: '/reflect', label: 'Reflect', icon: NotebookPen },
  { value: '/pray', label: 'Pray', icon: HeartHandshake },
]

const BIBLE_NAV_ITEMS: ReadonlyArray<SegmentedControlOption<BibleNavPath>> = [
  { value: '/bible', label: 'Read', icon: BookOpen },
  { value: '/bible/browse', label: 'Books', icon: Library },
  { value: '/bible/search', label: 'Search', icon: Search },
]

function resolveActiveBiblePath(pathname: string): BibleNavPath | null {
  if (pathname === '/bible' || pathname === '/bible/') return '/bible'
  if (pathname === '/bible/browse' || pathname.startsWith('/bible/browse/')) return '/bible/browse'
  if (pathname === '/bible/search' || pathname.startsWith('/bible/search/')) return '/bible/search'
  return null
}

interface PrimaryNavTabsProps {
  mode?: PrimaryNavMode
  variant?: 'header' | 'floating'
  onOpenCommandPalette?: () => void
  className?: string
}

/** Shared segmented tab navigation rendered in the desktop header and floating mobile dock. */
export function PrimaryNavTabs({
  mode = 'devo',
  variant = 'header',
  onOpenCommandPalette,
  className,
}: PrimaryNavTabsProps) {
  const isFloating = variant === 'floating'
  const isBibleMode = mode === 'bible'
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const audio = usePassageAudio()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const dateSearch = activeDateKey !== todayKey ? { date: activeDateKey } : {}
  const activeDevoPath =
    DEVO_NAV_ITEMS.find(({ value }) => pathname === value || pathname.startsWith(`${value}/`))
      ?.value ?? null
  const activeBiblePath = resolveActiveBiblePath(pathname)

  const controlClassName = cn(
    isFloating
      ? 'pointer-events-auto min-w-0 flex-1 max-w-xs rounded-xl border border-border/80 bg-muted/90 shadow-lg backdrop-blur-md'
      : 'hidden sm:flex',
    className,
  )

  const control = isBibleMode ? (
    <SegmentedControl
      as="nav"
      ariaLabel="Bible navigation"
      options={BIBLE_NAV_ITEMS}
      value={activeBiblePath}
      layout={isFloating ? 'grid' : 'inline'}
      size={isFloating ? 'md' : 'sm'}
      className={controlClassName}
      renderOption={(option, { isActive, className: itemClassName, content }) => (
        <Link
          key={option.value}
          to={option.value}
          aria-current={isActive ? 'page' : undefined}
          onClick={() => hapticTap()}
          className={cn(itemClassName, isFloating && 'px-2 min-[380px]:px-3')}
        >
          {content}
        </Link>
      )}
    />
  ) : (
    <SegmentedControl
      as="nav"
      ariaLabel="Primary navigation"
      options={DEVO_NAV_ITEMS}
      value={activeDevoPath}
      layout={isFloating ? 'grid' : 'inline'}
      size={isFloating ? 'md' : 'sm'}
      className={controlClassName}
      renderOption={(option, { isActive, className: itemClassName, content }) =>
        option.value === '/pray' ? (
          <Link
            key={option.value}
            to="/pray"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => hapticTap()}
            className={cn(itemClassName, isFloating && 'px-2 min-[380px]:px-3')}
          >
            {content}
          </Link>
        ) : (
          <Link
            key={option.value}
            to={option.value}
            search={dateSearch}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => hapticTap()}
            className={cn(itemClassName, isFloating && 'px-2 min-[380px]:px-3')}
          >
            {content}
          </Link>
        )
      }
    />
  )

  if (!isFloating) return control

  const isAudioOpen = audio.isOpen
  const isAudioPlaying = isAudioOpen && audio.isPlaying

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center justify-center bg-linear-to-t from-background from-30% via-background/80 via-70% to-transparent px-4 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:hidden">
      {control}
      {onOpenCommandPalette ? (
        <div className="ml-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label={
              isAudioPlaying ? 'Open command palette (audio playing)' : 'Open command palette'
            }
            className={cn(
              'pointer-events-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isAudioPlaying
                ? 'border-primary/80 bg-primary text-primary-foreground hover:bg-primary/90'
                : 'border-border/80 bg-muted/90 text-foreground/80 hover:text-foreground',
            )}
          >
            {isAudioPlaying ? (
              <AudioPlayingIndicator className="h-4 w-4" />
            ) : (
              <Command className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      ) : (
        <div
          aria-hidden={!isAudioOpen}
          className={cn(
            'shrink-0 transition-[width,margin,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            isAudioOpen
              ? 'ml-2.5 w-11 scale-100 opacity-100'
              : 'pointer-events-none ml-0 w-0 scale-75 overflow-hidden opacity-0',
          )}
        >
          <button
            type="button"
            tabIndex={isAudioOpen ? 0 : -1}
            disabled={!isAudioOpen}
            onClick={() => {
              hapticTap()
              audio.togglePlayPause()
            }}
            aria-label={audio.isPlaying ? 'Pause audio' : 'Play audio'}
            className="pointer-events-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary/80 bg-primary text-primary-foreground shadow-lg transition-colors hover:bg-primary/90 disabled:pointer-events-none"
          >
            {audio.isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : audio.isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px]" />
            )}
          </button>
        </div>
      )}
    </div>
  )
}

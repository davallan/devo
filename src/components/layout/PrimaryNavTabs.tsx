import { Link, useRouterState } from '@tanstack/react-router'
import { BookOpen, HeartHandshake, Loader2, NotebookPen, Pause, Play } from 'lucide-react'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { usePassageAudioDock } from '@/contexts/passage-audio-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type PrimaryNavPath = '/read' | '/reflect' | '/pray'

const PRIMARY_NAV_ITEMS: ReadonlyArray<SegmentedControlOption<PrimaryNavPath>> = [
  { value: '/read', label: 'Read', icon: BookOpen },
  { value: '/reflect', label: 'Reflect', icon: NotebookPen },
  { value: '/pray', label: 'Pray', icon: HeartHandshake },
]

interface PrimaryNavTabsProps {
  variant?: 'header' | 'floating'
  className?: string
}

/** Shared segmented tab navigation rendered in the desktop header and floating mobile dock. */
export function PrimaryNavTabs({ variant = 'header', className }: PrimaryNavTabsProps) {
  const isFloating = variant === 'floating'
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { dockAudio } = usePassageAudioDock()
  const activePath =
    PRIMARY_NAV_ITEMS.find(({ value }) => pathname === value || pathname.startsWith(`${value}/`))
      ?.value ?? null

  const control = (
    <SegmentedControl
      as="nav"
      ariaLabel="Primary navigation"
      options={PRIMARY_NAV_ITEMS}
      value={activePath}
      layout={isFloating ? 'grid' : 'inline'}
      size={isFloating ? 'md' : 'sm'}
      className={cn(
        isFloating
          ? 'pointer-events-auto min-w-0 flex-1 max-w-xs rounded-xl border border-border/80 bg-muted/90 shadow-lg backdrop-blur-md'
          : 'hidden sm:flex',
        className,
      )}
      renderOption={(option, { className: itemClassName, content }) => (
        <Link
          key={option.value}
          to={option.value}
          onClick={() => hapticTap()}
          className={itemClassName}
        >
          {content}
        </Link>
      )}
    />
  )

  if (!isFloating) return control

  const isAudioOpen = Boolean(dockAudio?.isOpen)

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center justify-center px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:hidden">
      {control}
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
            dockAudio?.onTogglePlayPause()
          }}
          aria-label={dockAudio?.isPlaying ? 'Pause audio' : 'Play audio'}
          className="pointer-events-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary/80 bg-primary text-primary-foreground shadow-lg transition-colors hover:bg-primary/90 disabled:pointer-events-none"
        >
          {dockAudio?.isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : dockAudio?.isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px]" />
          )}
        </button>
      </div>
    </div>
  )
}

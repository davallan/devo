import { Link, useRouterState } from '@tanstack/react-router'
import { BookOpen, HeartHandshake, NotebookPen } from 'lucide-react'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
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
          ? 'pointer-events-auto w-full max-w-xs rounded-xl border border-border/80 bg-muted/90 shadow-lg backdrop-blur-md'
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

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:hidden">
      {control}
    </div>
  )
}

import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { BookOpen, HeartHandshake, NotebookPen } from 'lucide-react'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const PRIMARY_NAV_ITEMS = [
  { to: '/read', label: 'Read', icon: BookOpen },
  { to: '/reflect', label: 'Reflect', icon: NotebookPen },
  { to: '/pray', label: 'Pray', icon: HeartHandshake },
] as const

interface PrimaryNavTabsProps {
  variant?: 'header' | 'floating'
  className?: string
}

interface IndicatorRect {
  left: number
  width: number
  animate: boolean
}

/** Shared segmented tab navigation rendered in the desktop header and floating mobile dock. */
export function PrimaryNavTabs({ variant = 'header', className }: PrimaryNavTabsProps) {
  const isFloating = variant === 'floating'
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const activeIndex = PRIMARY_NAV_ITEMS.findIndex(
    ({ to }) => pathname === to || pathname.startsWith(`${to}/`),
  )

  const navRef = useRef<HTMLElement | null>(null)
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([])
  const [indicator, setIndicator] = useState<IndicatorRect | null>(null)

  useLayoutEffect(() => {
    const measure = (animateOnChange: boolean) => {
      const activeEl = activeIndex >= 0 ? tabRefs.current[activeIndex] : null
      if (!activeEl || activeEl.offsetWidth === 0) return
      const nextLeft = activeEl.offsetLeft
      const nextWidth = activeEl.offsetWidth
      setIndicator((prev) => {
        if (prev && prev.left === nextLeft && prev.width === nextWidth) return prev
        return {
          left: nextLeft,
          width: nextWidth,
          animate: animateOnChange && prev !== null,
        }
      })
    }

    measure(true)

    const navEl = navRef.current
    if (!navEl || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure(false))
    observer.observe(navEl)
    return () => observer.disconnect()
  }, [activeIndex, isFloating])

  const nav = (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className={cn(
        'relative items-center gap-1 bg-muted p-1',
        isFloating
          ? 'pointer-events-auto grid w-full max-w-xs grid-cols-3 rounded-xl border border-border/80 bg-muted/90 shadow-lg backdrop-blur-md'
          : 'hidden rounded-lg sm:flex',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-1 left-0 bg-background shadow-xs motion-reduce:transition-none',
          isFloating ? 'rounded-lg' : 'rounded-md',
          indicator?.animate && 'transition-[transform,width,opacity] duration-200 ease-out',
          activeIndex >= 0 && indicator ? 'opacity-100' : 'opacity-0',
        )}
        style={
          indicator
            ? {
                width: `${indicator.width}px`,
                transform: `translate3d(${indicator.left}px, 0, 0)`,
              }
            : undefined
        }
      />

      {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon }, index) => (
        <Link
          key={to}
          to={to}
          ref={(el) => {
            tabRefs.current[index] = el
          }}
          onClick={() => hapticTap()}
          className={cn(
            'relative z-10 inline-flex items-center justify-center gap-1.5 text-sm font-medium transition-colors',
            isFloating ? 'rounded-lg px-3 py-2' : 'rounded-md px-3 py-1',
          )}
          activeProps={{ className: 'text-foreground' }}
          inactiveProps={{ className: 'text-muted-foreground hover:text-foreground' }}
        >
          <Icon
            className={cn(
              'shrink-0 transition-colors',
              isFloating ? 'h-4 w-4' : 'h-3.5 w-3.5',
              index === activeIndex && 'text-primary',
            )}
          />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  )

  if (!isFloating) return nav

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:hidden">
      {nav}
    </div>
  )
}

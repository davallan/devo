import type React from 'react'
import { useLayoutEffect, useRef, useState } from 'react'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface SegmentedControlOption<T extends string | number> {
  value: T
  label?: React.ReactNode
  icon?: React.ComponentType<{ className?: string }>
  ariaLabel?: string
}

interface SegmentedControlOptionRenderCtx {
  isActive: boolean
  className: string
  content: React.ReactNode
}

interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedControlOption<T>>
  value: T | null
  onChange?: (value: T) => void
  label?: string
  ariaLabel?: string
  as?: 'div' | 'nav'
  layout?: 'grid' | 'inline' | 'scroll'
  size?: 'sm' | 'md'
  className?: string
  pillClassName?: string
  renderOption?: (
    option: SegmentedControlOption<T>,
    ctx: SegmentedControlOptionRenderCtx,
  ) => React.ReactNode
}

interface IndicatorRect {
  left: number
  width: number
  animate: boolean
}

/**
 * Shared segmented control with a sliding active pill and accent-colored active icon.
 * Powers primary navigation, devotional Morning/Evening selection, and settings toggles.
 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  label,
  ariaLabel,
  as = 'div',
  layout = 'grid',
  size = 'sm',
  className,
  pillClassName,
  renderOption,
}: SegmentedControlProps<T>) {
  const activeIndex = value === null ? -1 : options.findIndex((opt) => opt.value === value)
  const containerRef = useRef<HTMLElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [indicator, setIndicator] = useState<IndicatorRect | null>(null)

  useLayoutEffect(() => {
    const containerEl = containerRef.current
    if (!containerEl) return

    const measure = (animateOnChange: boolean) => {
      if (activeIndex < 0) {
        setIndicator(null)
        return
      }
      const activeEl = containerEl.children.item(activeIndex + 1) as HTMLElement | null
      if (!activeEl || activeEl.offsetWidth === 0) return
      const nextLeft = activeEl.offsetLeft
      const nextWidth = activeEl.offsetWidth
      let shouldAnimate = false
      setIndicator((prev) => {
        if (prev && prev.left === nextLeft && prev.width === nextWidth) return prev
        shouldAnimate = animateOnChange && prev !== null
        return {
          left: nextLeft,
          width: nextWidth,
          animate: shouldAnimate,
        }
      })

      const scrollEl = scrollRef.current
      if (layout === 'scroll' && scrollEl) {
        const viewLeft = scrollEl.scrollLeft
        const viewRight = viewLeft + scrollEl.clientWidth
        const elLeft = nextLeft
        const elRight = nextLeft + nextWidth
        const behavior = shouldAnimate ? 'smooth' : 'auto'
        if (elLeft < viewLeft) {
          scrollEl.scrollTo({ left: Math.max(0, elLeft - 4), behavior })
        } else if (elRight > viewRight) {
          scrollEl.scrollTo({ left: elRight - scrollEl.clientWidth + 4, behavior })
        }
      }
    }

    measure(true)

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure(false))
    observer.observe(containerEl)
    if (scrollRef.current) observer.observe(scrollRef.current)
    return () => observer.disconnect()
  }, [activeIndex, options.length, layout, size])

  const isInline = layout === 'inline'
  const isScroll = layout === 'scroll'
  const isMd = size === 'md'

  const trackClassName = cn(
    'relative items-center gap-1 rounded-lg bg-muted p-1',
    isInline ? 'inline-flex' : isScroll ? 'inline-flex min-w-full' : 'grid',
    className,
  )

  const trackStyle =
    isInline || isScroll
      ? undefined
      : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }

  const trackInner = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-1 left-0 bg-background shadow-xs motion-reduce:transition-none',
          isMd ? 'rounded-lg' : 'rounded-md',
          indicator?.animate && 'transition-[transform,width,opacity] duration-200 ease-out',
          activeIndex >= 0 && indicator ? 'opacity-100' : 'opacity-0',
          pillClassName,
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

      {options.map((option, index) => {
        const isActive = index === activeIndex
        const Icon = option.icon

        const itemClassName = cn(
          'relative z-10 inline-flex items-center justify-center gap-1.5 font-medium transition-colors whitespace-nowrap',
          isScroll && 'flex-1 shrink-0',
          isMd
            ? 'rounded-lg px-3 py-2 text-sm'
            : isInline
              ? 'rounded-md px-3 py-1 text-sm'
              : isScroll
                ? 'rounded-md px-2.5 py-1.5 text-xs sm:text-sm'
                : 'rounded-md px-2 py-1.5 text-xs sm:text-sm',
          isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        )

        const content = (
          <>
            {Icon && (
              <Icon
                className={cn(
                  'shrink-0 transition-colors',
                  isMd ? 'h-4 w-4' : 'h-3.5 w-3.5',
                  isActive && 'text-primary',
                )}
              />
            )}
            {option.label && <span>{option.label}</span>}
          </>
        )

        if (renderOption) {
          return renderOption(option, {
            isActive,
            className: itemClassName,
            content,
          })
        }

        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            tabIndex={isActive || (activeIndex === -1 && index === 0) ? 0 : -1}
            aria-selected={isActive}
            aria-label={option.ariaLabel}
            onClick={() => {
              hapticTap()
              onChange?.(option.value)
            }}
            onKeyDown={(e) => {
              let nextIdx: number | null = null
              if (e.key === 'ArrowRight') nextIdx = (index + 1) % options.length
              else if (e.key === 'ArrowLeft')
                nextIdx = (index - 1 + options.length) % options.length
              else if (e.key === 'Home') nextIdx = 0
              else if (e.key === 'End') nextIdx = options.length - 1
              if (nextIdx === null) return

              e.preventDefault()
              hapticTap()
              const nextOpt = options[nextIdx]
              onChange?.(nextOpt.value)
              const tabEl = containerRef.current?.children.item(nextIdx + 1) as
                | HTMLElement
                | null
              tabEl?.focus()
            }}
            className={cn(itemClassName, 'cursor-pointer')}
          >
            {content}
          </button>
        )
      })}
    </>
  )

  const track =
    as === 'nav' ? (
      <nav
        ref={(el) => {
          containerRef.current = el
        }}
        aria-label={ariaLabel ?? label}
        style={trackStyle}
        className={trackClassName}
      >
        {trackInner}
      </nav>
    ) : (
      <div
        ref={(el) => {
          containerRef.current = el
        }}
        role="tablist"
        aria-label={ariaLabel ?? label}
        style={trackStyle}
        className={trackClassName}
      >
        {trackInner}
      </div>
    )

  const wrappedTrack = isScroll ? (
    <div
      ref={scrollRef}
      className="max-w-full overflow-x-auto rounded-lg bg-muted [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {track}
    </div>
  ) : (
    track
  )

  if (!label) return wrappedTrack

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">{label}</span>
      {wrappedTrack}
    </div>
  )
}

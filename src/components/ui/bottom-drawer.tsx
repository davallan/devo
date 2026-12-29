import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const BottomDrawer = DialogPrimitive.Root
const BottomDrawerTrigger = DialogPrimitive.Trigger
const BottomDrawerPortal = DialogPrimitive.Portal
const BottomDrawerClose = DialogPrimitive.Close

const OVERFLOW_SCROLL_VALUES = new Set(['auto', 'scroll', 'overlay'])
const OVERSCROLL_SKIRT_PX = 80

function findScrollableAncestor(target: EventTarget | null, boundary: HTMLElement): HTMLElement | null {
  let node = target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  while (node && node !== boundary) {
    if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1) {
      const overflowY = window.getComputedStyle(node).overflowY
      if (OVERFLOW_SCROLL_VALUES.has(overflowY)) {
        return node
      }
    }
    node = node.parentElement
  }
  return null
}

function findHorizontalScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
): HTMLElement | null {
  let node = target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  while (node && node !== boundary) {
    if (node instanceof HTMLElement && node.scrollWidth > node.clientWidth + 1) {
      const overflowX = window.getComputedStyle(node).overflowX
      if (OVERFLOW_SCROLL_VALUES.has(overflowX)) {
        return node
      }
    }
    node = node.parentElement
  }
  return null
}

const BottomDrawerContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    showClose?: boolean
    expandable?: boolean
    expanded?: boolean
    onExpandedChange?: (expanded: boolean) => void
    /** Always-visible top section for expandable sheets; `children` render below and slide up from off-screen. */
    peekContent?: React.ReactNode
  }
>(({
  className,
  children,
  showClose = false,
  expandable = false,
  expanded = false,
  onExpandedChange,
  peekContent,
  style,
  onOpenAutoFocus,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  ...props
}, ref) => {
  const isSnapSheet = Boolean(expandable && peekContent !== undefined)
  const [contentEl, setContentEl] = React.useState<HTMLDivElement | null>(null)
  const [peekEl, setPeekEl] = React.useState<HTMLDivElement | null>(null)
  const setRefs = React.useCallback(
    (node: HTMLDivElement | null) => {
      setContentEl(node)
      if (typeof ref === 'function') {
        ref(node)
      } else if (ref) {
        ref.current = node
      }
    },
    [ref],
  )
  const closeBtnRef = React.useRef<HTMLButtonElement | null>(null)
  const dragStartRef = React.useRef<{
    x: number
    y: number
    time: number
    startOffset: number
    scrollable: HTMLElement | null
    horizontalScrollable: HTMLElement | null
    axisLocked: 'none' | 'vertical'
  } | null>(null)

  const [collapsedOffset, setCollapsedOffset] = React.useState(0)
  const [entered, setEntered] = React.useState(!isSnapSheet)
  const dragDeltaRef = React.useRef(0)
  const [dragDelta, setDragDelta] = React.useState(0)
  const [isDragging, setIsDragging] = React.useState(false)

  // Measure the off-screen collapsed offset synchronously before paint and whenever sizes change.
  React.useLayoutEffect(() => {
    if (!isSnapSheet || !contentEl || !peekEl) return

    const measure = () => {
      const paddingBottom = Number.parseFloat(window.getComputedStyle(contentEl).paddingBottom) || 0
      const visibleBottomPad = Math.max(0, paddingBottom - OVERSCROLL_SKIRT_PX)
      const visibleFullHeight = Math.max(0, contentEl.offsetHeight - OVERSCROLL_SKIRT_PX)
      const visiblePeekHeight = peekEl.offsetTop + peekEl.offsetHeight + visibleBottomPad
      const nextOffset = Math.max(0, Math.round(visibleFullHeight - visiblePeekHeight))
      setCollapsedOffset((prev) => (prev === nextOffset ? prev : nextOffset))
    }

    measure()

    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(contentEl)
    ro.observe(peekEl)
    return () => ro.disconnect()
  }, [isSnapSheet, contentEl, peekEl])

  // Slide snap sheet up smoothly from off-screen after initial collapsedOffset measurement.
  React.useEffect(() => {
    if (!isSnapSheet || !contentEl) return
    const rafId = window.requestAnimationFrame(() => {
      setEntered(true)
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [isSnapSheet, contentEl])

  // Prevent vertical touch-drags on the fixed drawer from scrolling the passage behind it.
  React.useEffect(() => {
    if (!contentEl) return
    const handleNativeTouchMove = (e: TouchEvent) => {
      const start = dragStartRef.current
      if (!start || e.touches.length !== 1) return
      const deltaX = e.touches[0].clientX - start.x
      const delta = e.touches[0].clientY - start.y
      if (start.axisLocked === 'none') {
        if (Math.abs(deltaX) > 6 && Math.abs(deltaX) >= Math.abs(delta)) {
          return
        }
        if (Math.abs(delta) > Math.abs(deltaX) && e.cancelable) {
          e.preventDefault()
        }
        return
      }
      if (start.scrollable && (delta <= 0 || start.scrollable.scrollTop > 0)) {
        return
      }
      if (e.cancelable) {
        e.preventDefault()
      }
    }
    contentEl.addEventListener('touchmove', handleNativeTouchMove, { passive: false })
    return () => {
      contentEl.removeEventListener('touchmove', handleNativeTouchMove)
    }
  }, [contentEl])

  const baseOffset = isSnapSheet && !expanded ? collapsedOffset : 0

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchStart?.(e)
    if (e.defaultPrevented || e.touches.length !== 1) return
    const scrollable = findScrollableAncestor(e.target, e.currentTarget)
    if (scrollable && scrollable.scrollTop > 0) {
      dragStartRef.current = null
      return
    }
    const horizontalScrollable = findHorizontalScrollableAncestor(e.target, e.currentTarget)
    dragStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
      startOffset: baseOffset,
      scrollable,
      horizontalScrollable,
      axisLocked: horizontalScrollable ? 'none' : 'vertical',
    }
    dragDeltaRef.current = 0
    setIsDragging(!horizontalScrollable)
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchMove?.(e)
    const start = dragStartRef.current
    if (!start || e.touches.length !== 1) return
    const deltaX = e.touches[0].clientX - start.x
    const delta = e.touches[0].clientY - start.y

    if (start.axisLocked === 'none') {
      if (Math.abs(deltaX) > 6 && Math.abs(deltaX) >= Math.abs(delta)) {
        // Yield to horizontal scrolling (e.g., highlight category chip strip)
        dragStartRef.current = null
        dragDeltaRef.current = 0
        setIsDragging(false)
        setDragDelta(0)
        return
      }
      if (Math.abs(delta) > 8 && Math.abs(delta) > Math.abs(deltaX) * 1.2) {
        start.axisLocked = 'vertical'
        setIsDragging(true)
      } else {
        return
      }
    }

    if (start.scrollable && (delta <= 0 || start.scrollable.scrollTop > 0)) {
      dragStartRef.current = null
      dragDeltaRef.current = 0
      setIsDragging(false)
      setDragDelta(0)
      return
    }

    if (isSnapSheet) {
      const rawOffset = start.startOffset + delta
      const clampedOffset =
        rawOffset < 0 ? Math.max(-56, rawOffset * 0.18) : rawOffset
      const nextDelta = clampedOffset - start.startOffset
      dragDeltaRef.current = nextDelta
      setDragDelta(nextDelta)
      return
    }

    const nextDelta =
      delta > 0
        ? delta
        : expandable && !expanded
          ? Math.max(-72, delta * 0.45)
          : delta * 0.15
    dragDeltaRef.current = nextDelta
    setDragDelta(nextDelta)
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchEnd?.(e)
    const start = dragStartRef.current
    const finalDelta = dragDeltaRef.current
    dragStartRef.current = null
    dragDeltaRef.current = 0
    setIsDragging(false)
    setDragDelta(0)
    if (!start) return
    const elapsed = Math.max(1, Date.now() - start.time)
    const velocity = finalDelta / elapsed

    if (isSnapSheet && onExpandedChange) {
      const finalOffset = start.startOffset + finalDelta
      if (!expanded) {
        if (finalDelta < -Math.min(48, Math.max(24, collapsedOffset * 0.25)) || (finalDelta < -14 && velocity < -0.35)) {
          hapticTap()
          onExpandedChange(true)
          return
        }
        if (finalDelta > 64 || (finalDelta > 20 && velocity > 0.4)) {
          closeBtnRef.current?.click()
        }
        return
      }

      // Expanded: swipe past collapsed + dismiss threshold closes; moderate swipe collapses to peek.
      if (
        finalOffset > collapsedOffset + 72 ||
        (finalOffset > collapsedOffset + 24 && velocity > 0.55)
      ) {
        closeBtnRef.current?.click()
        return
      }
      if (finalDelta > Math.min(64, Math.max(28, collapsedOffset * 0.28)) || (finalDelta > 20 && velocity > 0.4)) {
        hapticTap()
        onExpandedChange(false)
      }
      return
    }

    if (expandable && onExpandedChange) {
      if (!expanded && (finalDelta < -36 || (finalDelta < -14 && velocity < -0.35))) {
        hapticTap()
        onExpandedChange(true)
        return
      }
      if (expanded && (finalDelta > 64 || (finalDelta > 22 && velocity > 0.4))) {
        hapticTap()
        onExpandedChange(false)
        return
      }
      if (expanded) return
    }

    if (finalDelta > 72 || (finalDelta > 24 && velocity > 0.45)) {
      closeBtnRef.current?.click()
    }
  }

  const handleTouchCancel = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchCancel?.(e)
    dragStartRef.current = null
    dragDeltaRef.current = 0
    setIsDragging(false)
    setDragDelta(0)
  }

  const currentOffset = baseOffset + dragDelta
  const expandProgress =
    isSnapSheet && collapsedOffset > 0
      ? Math.max(0, Math.min(1, 1 - currentOffset / collapsedOffset))
      : expanded
        ? 1
        : 0
  const expandedContentOpacity = isSnapSheet
    ? Math.min(1, expandProgress * 1.45)
    : 1

  const computedTransform = isSnapSheet
    ? entered
      ? `translateY(${currentOffset}px)`
      : 'translateY(100%)'
    : dragDelta !== 0
      ? `translateY(${dragDelta}px)`
      : undefined

  const computedTransition =
    isDragging || (isSnapSheet && !entered)
      ? 'none'
      : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'

  const handleBar =
    expandable && onExpandedChange ? (
      <button
        type="button"
        aria-label={expanded ? 'Collapse drawer' : 'Expand drawer'}
        aria-expanded={expanded}
        onClick={() => {
          hapticTap()
          onExpandedChange(!expanded)
        }}
        className="mx-auto -mt-1.5 mb-1 flex w-24 cursor-pointer items-center justify-center rounded-full py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className="h-1 w-9 rounded-full bg-muted-foreground/30 transition-colors"
        />
      </button>
    ) : (
      <div
        aria-hidden="true"
        className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted-foreground/25"
      />
    )

  return (
    <BottomDrawerPortal>
      <DialogPrimitive.Content
        ref={setRefs}
        onOpenAutoFocus={(e) => {
          onOpenAutoFocus?.(e)
          // Keep focus/scroll position in the passage when selecting verses or sentences
          e.preventDefault()
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{
          ...style,
          transform: computedTransform,
          transition: computedTransition,
        }}
        className={cn(
          'fixed inset-x-0 z-40 mx-auto w-full max-w-lg touch-none overscroll-contain rounded-t-2xl border border-b-0 border-border/80 bg-popover/95 px-4 pt-2.5 text-popover-foreground shadow-2xl backdrop-blur-md focus:outline-none dark:border-foreground/15',
          isSnapSheet
            ? 'bottom-[-80px] flex max-h-[calc(72dvh+80px)] flex-col overflow-hidden pb-[calc(1.75rem+80px+env(safe-area-inset-bottom,0px))]'
            : 'animate-slide-in-bottom bottom-0 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]',
          className,
        )}
        {...props}
      >
        {isSnapSheet ? (
          <>
            <div ref={setPeekEl} className="shrink-0">
              {handleBar}
              {peekContent}
            </div>
            <div
              aria-hidden={!expanded}
              inert={!expanded}
              style={{
                opacity: expandedContentOpacity,
                transition: isDragging ? 'none' : 'opacity 180ms ease-out',
              }}
              className={cn(
                'flex min-h-0 flex-1 flex-col',
                !expanded && 'pointer-events-none',
              )}
            >
              {children}
            </div>
          </>
        ) : (
          <>
            {handleBar}
            {children}
          </>
        )}
        <DialogPrimitive.Close
          ref={closeBtnRef}
          className={cn(
            showClose
              ? 'absolute right-2.5 top-2.5 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8'
              : 'sr-only',
          )}
          tabIndex={showClose ? 0 : -1}
          aria-hidden={!showClose}
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </BottomDrawerPortal>
  )
})
BottomDrawerContent.displayName = 'BottomDrawerContent'

const BottomDrawerTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-sm font-semibold leading-tight text-primary', className)}
    {...props}
  />
))
BottomDrawerTitle.displayName = 'BottomDrawerTitle'

const BottomDrawerDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-xs text-muted-foreground', className)}
    {...props}
  />
))
BottomDrawerDescription.displayName = 'BottomDrawerDescription'

export {
  BottomDrawer,
  BottomDrawerClose,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerPortal,
  BottomDrawerTitle,
  BottomDrawerTrigger,
}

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
  }
>(({
  className,
  children,
  showClose = false,
  expandable = false,
  expanded = false,
  onExpandedChange,
  style,
  onOpenAutoFocus,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  ...props
}, ref) => {
  const [contentEl, setContentEl] = React.useState<HTMLDivElement | null>(null)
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
    scrollable: HTMLElement | null
    horizontalScrollable: HTMLElement | null
    axisLocked: 'none' | 'vertical'
  } | null>(null)
  const dragYRef = React.useRef(0)
  const [dragY, setDragY] = React.useState(0)
  const [isDragging, setIsDragging] = React.useState(false)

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
      scrollable,
      horizontalScrollable,
      axisLocked: horizontalScrollable ? 'none' : 'vertical',
    }
    dragYRef.current = 0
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
        dragYRef.current = 0
        setIsDragging(false)
        setDragY(0)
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
      dragYRef.current = 0
      setIsDragging(false)
      setDragY(0)
      return
    }
    const nextDragY =
      delta > 0
        ? delta
        : expandable && !expanded
          ? Math.max(-72, delta * 0.45)
          : delta * 0.15
    dragYRef.current = nextDragY
    setDragY(nextDragY)
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchEnd?.(e)
    const start = dragStartRef.current
    const finalDragY = dragYRef.current
    dragStartRef.current = null
    dragYRef.current = 0
    setIsDragging(false)
    setDragY(0)
    if (!start) return
    const elapsed = Math.max(1, Date.now() - start.time)
    const velocity = finalDragY / elapsed

    if (expandable && onExpandedChange) {
      if (!expanded && (finalDragY < -36 || (finalDragY < -14 && velocity < -0.35))) {
        hapticTap()
        onExpandedChange(true)
        return
      }
      if (expanded && (finalDragY > 64 || (finalDragY > 22 && velocity > 0.4))) {
        hapticTap()
        onExpandedChange(false)
        return
      }
      if (expanded) return
    }

    if (finalDragY > 72 || (finalDragY > 24 && velocity > 0.45)) {
      closeBtnRef.current?.click()
    }
  }

  const handleTouchCancel = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onTouchCancel?.(e)
    dragStartRef.current = null
    dragYRef.current = 0
    setIsDragging(false)
    setDragY(0)
  }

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
          transform: dragY !== 0 ? `translateY(${dragY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={cn(
          'animate-slide-in-bottom fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-lg touch-none overscroll-contain rounded-t-2xl border border-b-0 border-border/80 bg-popover/95 px-4 pt-2.5 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] text-popover-foreground shadow-2xl backdrop-blur-md focus:outline-none dark:border-foreground/15',
          className,
        )}
        {...props}
      >
        {expandable && onExpandedChange ? (
          <button
            type="button"
            aria-label={expanded ? 'Collapse drawer' : 'Expand drawer'}
            aria-expanded={expanded}
            onClick={() => {
              hapticTap()
              onExpandedChange(!expanded)
            }}
            className="mx-auto -mt-1 mb-1.5 flex w-20 cursor-pointer items-center justify-center py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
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
        )}
        {children}
        <DialogPrimitive.Close
          ref={closeBtnRef}
          className={cn(
            showClose
              ? 'absolute right-3.5 top-3.5 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer'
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

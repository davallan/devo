import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface CardStackProps<T> {
  items: T[]
  getKey: (item: T, index: number) => string
  renderCard: (item: T, index: number, helpers: { resetToStart: () => void }) => React.ReactNode
  isDraggable?: (item: T, index: number) => boolean
  initialIndex?: number
  onIndexChange?: (index: number) => void
  statusLabel?: (currentIndex: number, total: number) => string
  renderEndAction?: (helpers: { resetToStart: () => void }) => React.ReactNode
  onComplete?: () => void
}

const TOUCH_SWIPE_THRESHOLD = 75
const DESKTOP_SWIPE_THRESHOLD = 44
const TOUCH_FLICK_MIN_DISTANCE = 35
const DESKTOP_FLICK_MIN_DISTANCE = 22
const TOUCH_FLICK_VELOCITY = 0.35
const DESKTOP_FLICK_VELOCITY = 0.22
const DRAG_LOCK_DISTANCE = 5
const EXIT_OFFSET_X = 440

type PointerDragState = {
  id: number
  pointerType: string
  x: number
  y: number
  time: number
  lock: 'horizontal' | 'vertical' | null
}

/**
 * Swipeable 3-layer card stack supporting touch/mouse drag and button navigation.
 */
export function CardStack<T>({
  items,
  getKey,
  renderCard,
  isDraggable = () => true,
  initialIndex = 0,
  onIndexChange,
  statusLabel,
  renderEndAction,
  onComplete,
}: CardStackProps<T>) {
  const [rawIndex, setRawIndex] = useState(() => Math.max(0, initialIndex))
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [activeSwipeThreshold, setActiveSwipeThreshold] = useState(TOUCH_SWIPE_THRESHOLD)
  const [isDragging, setIsDragging] = useState(false)
  const [exitDirection, setExitDirection] = useState<1 | -1 | null>(null)

  const stackContainerRef = useRef<HTMLDivElement | null>(null)
  const pointerStartRef = useRef<PointerDragState | null>(null)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    const el = stackContainerRef.current
    if (!el) return

    const handleTouchMove = (e: TouchEvent) => {
      const start = pointerStartRef.current
      if (!start) return
      if (e.touches.length !== 1) {
        start.lock = 'vertical'
        return
      }

      const touch = e.touches[0]
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y

      if (start.lock === null) {
        if (Math.hypot(dx, dy) < DRAG_LOCK_DISTANCE) return
        start.lock = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical'
      }

      if (start.lock === 'horizontal' && e.cancelable) {
        e.preventDefault()
      }
    }

    el.addEventListener('touchmove', handleTouchMove, { passive: false })
    return () => {
      el.removeEventListener('touchmove', handleTouchMove)
    }
  }, [])

  const totalCards = items.length
  const currentIndex = Math.min(rawIndex, Math.max(0, totalCards - 1))
  const currentItem = items[currentIndex]

  useEffect(() => {
    onIndexChange?.(currentIndex)
  }, [currentIndex, onIndexChange])
  const isLastCard = currentIndex >= totalCards - 1
  const canSwipeCurrent =
    Boolean(currentItem) &&
    isDraggable(currentItem, currentIndex) &&
    (!isLastCard || Boolean(onComplete))

  useEffect(() => {
    if (exitDirection === null) return
    const timer = window.setTimeout(() => {
      setExitDirection(null)
      setDragOffset({ x: 0, y: 0 })
      if (isLastCard) {
        onCompleteRef.current?.()
      } else {
        setRawIndex(Math.min(currentIndex + 1, Math.max(0, totalCards - 1)))
      }
    }, 200)
    return () => window.clearTimeout(timer)
  }, [exitDirection, isLastCard, currentIndex, totalCards])

  const advanceCard = (direction: 1 | -1) => {
    if (exitDirection !== null || !canSwipeCurrent) return
    hapticTap()
    setExitDirection(direction)
    setDragOffset({ x: direction * EXIT_OFFSET_X, y: 0 })
  }

  const goPrevious = () => {
    if (currentIndex <= 0 || exitDirection !== null) return
    hapticTap()
    setDragOffset({ x: 0, y: 0 })
    setRawIndex(Math.max(0, currentIndex - 1))
  }

  const resetToStart = useCallback(() => {
    hapticTap()
    setExitDirection(null)
    setDragOffset({ x: 0, y: 0 })
    setRawIndex(0)
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitDirection !== null || !canSwipeCurrent) return
    if (!e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea, a')) return

    const isDesktopSwipe =
      e.pointerType !== 'touch' ||
      (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches)
    setActiveSwipeThreshold(isDesktopSwipe ? DESKTOP_SWIPE_THRESHOLD : TOUCH_SWIPE_THRESHOLD)

    pointerStartRef.current = {
      id: e.pointerId,
      pointerType: e.pointerType,
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      lock: null,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return

    const dx = e.clientX - start.x
    const dy = e.clientY - start.y

    if (start.lock === null) {
      if (Math.hypot(dx, dy) < DRAG_LOCK_DISTANCE) return
      start.lock = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical'
      if (start.lock === 'horizontal') {
        setIsDragging(true)
        if (e.pointerType !== 'touch') {
          e.currentTarget.setPointerCapture(e.pointerId)
        }
      }
    }

    if (start.lock !== 'horizontal') return
    setIsDragging(true)
    setDragOffset({ x: dx, y: dy })
  }

  const releaseCaptureIfNeeded = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return
    pointerStartRef.current = null
    setIsDragging(false)
    releaseCaptureIfNeeded(e)

    if (start.lock !== 'horizontal') {
      setDragOffset({ x: 0, y: 0 })
      return
    }

    const dx = e.clientX - start.x
    const elapsed = Math.max(1, performance.now() - start.time)
    const velocity = Math.abs(dx) / elapsed
    const isDesktopSwipe =
      start.pointerType !== 'touch' ||
      (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches)
    const swipeThreshold = isDesktopSwipe ? DESKTOP_SWIPE_THRESHOLD : TOUCH_SWIPE_THRESHOLD
    const flickMinDistance = isDesktopSwipe
      ? DESKTOP_FLICK_MIN_DISTANCE
      : TOUCH_FLICK_MIN_DISTANCE
    const flickVelocity = isDesktopSwipe ? DESKTOP_FLICK_VELOCITY : TOUCH_FLICK_VELOCITY
    const shouldAdvance =
      Math.abs(dx) >= swipeThreshold ||
      (Math.abs(dx) >= flickMinDistance && velocity >= flickVelocity)

    if (shouldAdvance) {
      advanceCard(dx >= 0 ? 1 : -1)
    } else {
      setDragOffset({ x: 0, y: 0 })
    }
  }

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return
    pointerStartRef.current = null
    setIsDragging(false)
    releaseCaptureIfNeeded(e)
    setDragOffset({ x: 0, y: 0 })
  }

  const dragProgress = Math.min(1, Math.abs(dragOffset.x) / activeSwipeThreshold)
  const visibleLayers = Math.min(3, totalCards - currentIndex)

  return (
    <div className="space-y-4">
      <div ref={stackContainerRef} className="relative mx-auto w-full pb-6 select-none">
        {Array.from({ length: visibleLayers })
          .map((_, offset) => offset)
          .reverse()
          .map((offset) => {
            const cardIndex = currentIndex + offset
            const item = items[cardIndex]
            const isTop = offset === 0

            const baseScale = 1 - offset * 0.04
            const scaleBoost =
              offset === 1 ? dragProgress * 0.04 : offset === 2 ? dragProgress * 0.02 : 0
            const scale = baseScale + scaleBoost
            const baseTranslateY = offset * 10
            const translateYBoost = offset === 1 ? -dragProgress * 10 : 0

            const topTransform = isTop
              ? `translate3d(${dragOffset.x}px, ${dragOffset.y * 0.15}px, 0) rotate(${dragOffset.x * 0.04}deg)`
              : `translate3d(0, ${baseTranslateY + translateYBoost}px, 0) scale(${scale})`

            return (
              <Card
                key={getKey(item, cardIndex)}
                aria-hidden={!isTop}
                inert={!isTop}
                onPointerDown={isTop ? handlePointerDown : undefined}
                onPointerMove={isTop ? handlePointerMove : undefined}
                onPointerUp={isTop ? handlePointerEnd : undefined}
                onPointerCancel={isTop ? handlePointerCancel : undefined}
                onLostPointerCapture={isTop ? handlePointerCancel : undefined}
                style={{
                  transform: topTransform,
                  zIndex: visibleLayers - offset,
                  opacity: isTop && exitDirection !== null ? 0 : 1,
                  touchAction: isTop && canSwipeCurrent ? 'pan-y' : 'auto',
                }}
                className={cn(
                  'w-full shadow-md',
                  isTop ? 'relative' : 'pointer-events-none absolute inset-x-0 top-0',
                  !isDragging && 'transition-[transform,opacity] duration-200 ease-out',
                  isTop && canSwipeCurrent && 'cursor-grab active:cursor-grabbing',
                )}
              >
                <CardContent className="flex h-[calc(100dvh-21rem)] min-h-[260px] max-h-[540px] flex-col justify-between p-5 sm:h-[420px] sm:min-h-0 sm:max-h-[440px] sm:p-6">
                  {renderCard(item, cardIndex, { resetToStart })}
                </CardContent>
              </Card>
            )
          })}
      </div>

      {/* Stack Navigation Controls */}
      <div className="hidden sm:flex items-center justify-between gap-2 px-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={goPrevious}
          disabled={currentIndex === 0}
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </Button>

        <span className="text-xs text-muted-foreground">
          {statusLabel
            ? statusLabel(currentIndex, totalCards)
            : totalCards > 0
              ? `${currentIndex + 1} of ${totalCards}`
              : '0 of 0'}
        </span>

        {isLastCard && renderEndAction ? (
          renderEndAction({ resetToStart })
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => advanceCard(-1)}
            disabled={!canSwipeCurrent}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  )
}

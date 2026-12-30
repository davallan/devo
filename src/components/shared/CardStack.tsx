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

type TransitionPhase = 'idle' | 'exiting-left' | 'entering-prev' | 'canceling-prev'

const TRANSITION_DURATION_MS = 200
const RUBBER_BAND_FACTOR = 0.18
const RUBBER_BAND_MAX = 24

/**
 * Swipeable 3-layer card stack supporting touch/mouse drag and button navigation.
 * Swiping left dismisses the top card; swiping right brings the previous card back.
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
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase>('idle')
  const [stackWidth, setStackWidth] = useState(EXIT_OFFSET_X)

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
  const prevItem = currentIndex > 0 ? items[currentIndex - 1] : null

  useEffect(() => {
    onIndexChange?.(currentIndex)
  }, [currentIndex, onIndexChange])

  const isLastCard = currentIndex >= totalCards - 1
  const canSwipeLeft =
    Boolean(currentItem) &&
    isDraggable(currentItem, currentIndex) &&
    (!isLastCard || Boolean(onComplete))
  const canSwipeRight = currentIndex > 0
  const canInteract = canSwipeLeft || canSwipeRight

  useEffect(() => {
    if (transitionPhase === 'idle') return
    const timer = window.setTimeout(() => {
      if (transitionPhase === 'exiting-left') {
        setTransitionPhase('idle')
        setDragOffset({ x: 0, y: 0 })
        if (isLastCard) {
          onCompleteRef.current?.()
        } else {
          setRawIndex(Math.min(currentIndex + 1, Math.max(0, totalCards - 1)))
        }
      } else if (transitionPhase === 'entering-prev') {
        setTransitionPhase('idle')
        setDragOffset({ x: 0, y: 0 })
        setRawIndex(Math.max(0, currentIndex - 1))
      } else if (transitionPhase === 'canceling-prev') {
        setTransitionPhase('idle')
        setDragOffset({ x: 0, y: 0 })
      }
    }, TRANSITION_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [transitionPhase, isLastCard, currentIndex, totalCards])

  const measureStackWidth = () => {
    const measured = stackContainerRef.current?.clientWidth
    if (measured && measured > 0) {
      setStackWidth(measured)
      return measured
    }
    return EXIT_OFFSET_X
  }

  const advanceCard = () => {
    if (transitionPhase !== 'idle' || !canSwipeLeft) return
    hapticTap()
    setTransitionPhase('exiting-left')
    setDragOffset({ x: -EXIT_OFFSET_X, y: 0 })
  }

  const bringPreviousCard = () => {
    if (transitionPhase !== 'idle' || !canSwipeRight) return
    hapticTap()
    measureStackWidth()
    setTransitionPhase('entering-prev')
    setDragOffset({ x: 0, y: 0 })
  }

  const goPrevious = () => {
    if (currentIndex <= 0 || transitionPhase !== 'idle') return
    hapticTap()
    setDragOffset({ x: 0, y: 0 })
    setRawIndex(Math.max(0, currentIndex - 1))
  }

  const resetToStart = useCallback(() => {
    hapticTap()
    setTransitionPhase('idle')
    setDragOffset({ x: 0, y: 0 })
    setRawIndex(0)
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (transitionPhase !== 'idle' || !canInteract) return
    if (!e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea, a')) return

    measureStackWidth()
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
    const meetsThreshold =
      Math.abs(dx) >= swipeThreshold ||
      (Math.abs(dx) >= flickMinDistance && velocity >= flickVelocity)

    if (dx < 0) {
      if (meetsThreshold && canSwipeLeft) {
        advanceCard()
      } else {
        setDragOffset({ x: 0, y: 0 })
      }
    } else if (dx > 0) {
      if (meetsThreshold && canSwipeRight) {
        bringPreviousCard()
      } else if (canSwipeRight) {
        setTransitionPhase('canceling-prev')
        setDragOffset({ x: 0, y: 0 })
      } else {
        setDragOffset({ x: 0, y: 0 })
      }
    } else {
      setDragOffset({ x: 0, y: 0 })
    }
  }

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return
    pointerStartRef.current = null
    const wasDraggingRight = dragOffset.x > 0 && canSwipeRight
    setIsDragging(false)
    releaseCaptureIfNeeded(e)
    if (wasDraggingRight) {
      setTransitionPhase('canceling-prev')
    }
    setDragOffset({ x: 0, y: 0 })
  }

  const isDraggingLeft = isDragging && dragOffset.x < 0
  const isDraggingRight = isDragging && dragOffset.x > 0
  const isBringingPrev =
    (isDraggingRight && canSwipeRight) ||
    transitionPhase === 'entering-prev' ||
    transitionPhase === 'canceling-prev'

  const leftDragProgress =
    transitionPhase === 'exiting-left'
      ? 1
      : isDraggingLeft && canSwipeLeft
        ? Math.min(1, Math.abs(dragOffset.x) / activeSwipeThreshold)
        : 0

  const rightDragProgress =
    transitionPhase === 'entering-prev'
      ? 1
      : isDraggingRight && canSwipeRight
        ? Math.min(1, dragOffset.x / activeSwipeThreshold)
        : 0

  const topCardDragX =
    transitionPhase === 'exiting-left'
      ? -EXIT_OFFSET_X
      : isDraggingLeft
        ? canSwipeLeft
          ? dragOffset.x
          : Math.max(-RUBBER_BAND_MAX, dragOffset.x * RUBBER_BAND_FACTOR)
        : isDraggingRight && !canSwipeRight
          ? Math.min(RUBBER_BAND_MAX, dragOffset.x * RUBBER_BAND_FACTOR)
          : 0

  const topCardDragY =
    isDraggingLeft && canSwipeLeft ? dragOffset.y * 0.15 : 0

  const prevCardTranslateX =
    transitionPhase === 'entering-prev'
      ? 0
      : transitionPhase === 'canceling-prev'
        ? -stackWidth
        : Math.min(0, -stackWidth + dragOffset.x)

  const prevCardRotation = (prevCardTranslateX / Math.max(1, stackWidth)) * 5
  const prevCardOpacity =
    transitionPhase === 'entering-prev'
      ? 1
      : transitionPhase === 'canceling-prev'
        ? 0
        : Math.min(1, 0.35 + rightDragProgress * 0.65)

  const visibleLayers = Math.min(3, totalCards - currentIndex)

  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
        if (e.key === 'ArrowRight' && canSwipeLeft) {
          e.preventDefault()
          advanceCard()
        } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
          e.preventDefault()
          goPrevious()
        }
      }}
    >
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
              offset === 1
                ? leftDragProgress * 0.04
                : offset === 2
                  ? leftDragProgress * 0.02
                  : 0
            const scaleSink = rightDragProgress * 0.04
            const scale = baseScale + scaleBoost - scaleSink

            const baseTranslateY = offset * 10
            const translateYBoost = offset === 1 ? -leftDragProgress * 10 : 0
            const translateYSink = rightDragProgress * 10

            const cardTransform =
              isTop && !isBringingPrev
                ? `translate3d(${topCardDragX}px, ${topCardDragY}px, 0) rotate(${topCardDragX * 0.04}deg)`
                : `translate3d(0, ${baseTranslateY + translateYBoost + translateYSink}px, 0) scale(${scale})`

            return (
              <Card
                key={getKey(item, cardIndex)}
                aria-hidden={!isTop || transitionPhase === 'entering-prev'}
                inert={!isTop || transitionPhase === 'entering-prev'}
                onPointerDown={isTop ? handlePointerDown : undefined}
                onPointerMove={isTop ? handlePointerMove : undefined}
                onPointerUp={isTop ? handlePointerEnd : undefined}
                onPointerCancel={isTop ? handlePointerCancel : undefined}
                onLostPointerCapture={isTop ? handlePointerCancel : undefined}
                style={{
                  transform: cardTransform,
                  zIndex: visibleLayers - offset,
                  opacity: isTop && transitionPhase === 'exiting-left' ? 0 : 1,
                  touchAction: isTop && canInteract ? 'pan-y' : 'auto',
                }}
                className={cn(
                  'w-full shadow-md',
                  isTop ? 'relative' : 'pointer-events-none absolute inset-x-0 top-0',
                  !isDragging && 'transition-[transform,opacity] duration-200 ease-out',
                  isTop && canInteract && 'cursor-grab active:cursor-grabbing',
                )}
              >
                <CardContent className="flex h-[min(calc(100dvh-21rem),520px)] min-h-[220px] flex-col justify-between p-5 sm:h-[420px] sm:min-h-0 sm:max-h-[440px] sm:p-6">
                  {renderCard(item, cardIndex, { resetToStart })}
                </CardContent>
              </Card>
            )
          })}

        {prevItem && isBringingPrev && (
          <Card
            key={`prev-${getKey(prevItem, currentIndex - 1)}`}
            aria-hidden={transitionPhase !== 'entering-prev'}
            inert
            style={{
              transform: `translate3d(${prevCardTranslateX}px, 0, 0) rotate(${prevCardRotation}deg)`,
              zIndex: visibleLayers + 1,
              opacity: prevCardOpacity,
            }}
            className={cn(
              'pointer-events-none absolute inset-x-0 top-0 w-full shadow-lg',
              !isDragging && 'transition-[transform,opacity] duration-200 ease-out',
            )}
          >
            <CardContent className="flex h-[min(calc(100dvh-21rem),520px)] min-h-[220px] flex-col justify-between p-5 sm:h-[420px] sm:min-h-0 sm:max-h-[440px] sm:p-6">
              {renderCard(prevItem, currentIndex - 1, { resetToStart })}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Stack Navigation Controls */}
      <div className="hidden items-center justify-between gap-2 px-1 sm:flex">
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
            onClick={advanceCard}
            disabled={!canSwipeLeft}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  )
}

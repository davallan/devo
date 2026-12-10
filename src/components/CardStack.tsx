import { useRef, useState } from 'react'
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
  statusLabel?: (currentIndex: number, total: number) => string
  renderEndAction?: (helpers: { resetToStart: () => void }) => React.ReactNode
  onComplete?: () => void
}

const SWIPE_THRESHOLD = 90
const EXIT_OFFSET_X = 440

/**
 * Swipeable 3-layer card stack supporting touch/mouse drag and button navigation.
 */
export function CardStack<T>({
  items,
  getKey,
  renderCard,
  isDraggable = () => true,
  statusLabel,
  renderEndAction,
  onComplete,
}: CardStackProps<T>) {
  const [rawIndex, setRawIndex] = useState(0)
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [exitDirection, setExitDirection] = useState<1 | -1 | null>(null)

  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null)
  const exitTimerRef = useRef<number | null>(null)

  const totalCards = items.length
  const currentIndex = Math.min(rawIndex, Math.max(0, totalCards - 1))
  const currentItem = items[currentIndex]
  const isLastCard = currentIndex >= totalCards - 1
  const canSwipeCurrent =
    Boolean(currentItem) &&
    isDraggable(currentItem, currentIndex) &&
    (!isLastCard || Boolean(onComplete))

  const advanceCard = (direction: 1 | -1) => {
    if (exitDirection !== null || !canSwipeCurrent) return
    hapticTap()
    setExitDirection(direction)
    setDragOffset({ x: direction * EXIT_OFFSET_X, y: 0 })

    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current)
    exitTimerRef.current = window.setTimeout(() => {
      setExitDirection(null)
      setDragOffset({ x: 0, y: 0 })
      if (isLastCard) {
        onComplete?.()
      } else {
        setRawIndex((prev) => Math.min(prev + 1, totalCards - 1))
      }
    }, 200)
  }

  const goPrevious = () => {
    if (currentIndex <= 0 || exitDirection !== null) return
    hapticTap()
    setDragOffset({ x: 0, y: 0 })
    setRawIndex((prev) => Math.max(0, prev - 1))
  }

  const resetToStart = () => {
    hapticTap()
    setDragOffset({ x: 0, y: 0 })
    setRawIndex(0)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitDirection !== null || !canSwipeCurrent) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea, a')) return

    pointerStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    setIsDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return
    setDragOffset({ x: e.clientX - start.x, y: e.clientY - start.y })
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current
    if (!start || start.id !== e.pointerId) return
    pointerStartRef.current = null
    setIsDragging(false)

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (Math.abs(dragOffset.x) >= SWIPE_THRESHOLD) {
      advanceCard(dragOffset.x >= 0 ? 1 : -1)
    } else {
      setDragOffset({ x: 0, y: 0 })
    }
  }

  const dragProgress = Math.min(1, Math.abs(dragOffset.x) / SWIPE_THRESHOLD)
  const visibleLayers = Math.min(3, totalCards - currentIndex)

  return (
    <div className="space-y-4">
      <div className="relative mx-auto w-full pb-6 select-none">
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
                onPointerDown={isTop ? handlePointerDown : undefined}
                onPointerMove={isTop ? handlePointerMove : undefined}
                onPointerUp={isTop ? handlePointerEnd : undefined}
                onPointerCancel={isTop ? handlePointerEnd : undefined}
                style={{
                  transform: topTransform,
                  zIndex: visibleLayers - offset,
                  opacity: isTop && exitDirection !== null ? 0 : 1 - offset * 0.12,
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
      <div className="flex items-center justify-between gap-2 px-1">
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
            : `${currentIndex + 1} of ${totalCards}`}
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

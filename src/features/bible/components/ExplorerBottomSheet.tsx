import type React from 'react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { hapticTap } from '@/lib/haptics'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

export type SheetSnapPoint = 'peek' | 'half' | 'full'

const COMPACT_VIEWPORT_QUERY = '(max-width: 1023px)'
const PEEK_HEIGHT_PX = 216
const HALF_HEIGHT_RATIO = 0.56
const FULL_HEIGHT_RATIO = 0.96
const DRAG_ACTIVATION_PX = 8
const VELOCITY_SNAP_PX_PER_MS = 0.45

function subscribeCompactViewport(callback: () => void): () => void {
  const media = window.matchMedia(COMPACT_VIEWPORT_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getCompactViewportSnapshot(): boolean {
  return window.matchMedia(COMPACT_VIEWPORT_QUERY).matches
}

function getServerSnapshot(): boolean {
  return false
}

/** True on phones and tablets (`< lg` / `< 1024px`) where the bottom sheet replaces the desktop floating panel. */
function useIsCompactExplorerViewport(): boolean {
  return useSyncExternalStore(
    subscribeCompactViewport,
    getCompactViewportSnapshot,
    getServerSnapshot,
  )
}

function useViewportHeight(): number {
  const [height, setHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800,
  )

  useEffect(() => {
    const update = () => {
      const next = window.visualViewport?.height ?? window.innerHeight
      setHeight(Math.round(next))
    }
    update()
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [])

  return height
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

interface ExplorerBottomSheetProps {
  open: boolean
  /** Accessible title for screen readers (also used as fallback label). */
  title: string
  /** Optional key representing the currently inspected item; resets scroll when switched. */
  itemKey: string | null
  /** Optional external snap request (e.g. bump to 'half' when opening the inline Path search). */
  requestedSnap?: SheetSnapPoint | null
  /** Compact summary content always visible in Peek state (title, badge, subtitle, quick actions). */
  summary: React.ReactNode
  /** Full scrollable details revealed when dragged or tapped to Half or Full screen. */
  details: React.ReactNode
  onClose: () => void
}

/**
 * Non-modal Apple Maps-style multi-snap bottom drawer (`Peek → Half → Full Screen`)
 * for mobile & tablet exploration of the Bible Map and Bible Graph.
 *
 * Intentionally avoids Radix Dialog modal locks (`body { pointer-events: none }`,
 * focus trapping, `aria-hidden`) so the live map/graph, search bar, filters, and page
 * remain 100% interactive while the sheet is in Peek or Half state.
 */
export function ExplorerBottomSheet({
  open,
  title,
  itemKey,
  requestedSnap,
  summary,
  details,
  onClose,
}: ExplorerBottomSheetProps) {
  const isCompact = useIsCompactExplorerViewport()
  const viewportHeight = useViewportHeight()
  const [snap, setSnap] = useState<SheetSnapPoint>('peek')
  const [entered, setEntered] = useState(false)
  const [dragTranslateY, setDragTranslateY] = useState<number | null>(null)

  const [prevOpen, setPrevOpen] = useState(open)
  const [prevRequestedSnap, setPrevRequestedSnap] = useState<SheetSnapPoint | null | undefined>(
    requestedSnap,
  )

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setSnap(requestedSnap ?? 'peek')
      setDragTranslateY(null)
    } else {
      setEntered(false)
      setDragTranslateY(null)
    }
  }

  if (requestedSnap && requestedSnap !== prevRequestedSnap) {
    setPrevRequestedSnap(requestedSnap)
    if (open) {
      setSnap(requestedSnap)
    }
  } else if (!requestedSnap && prevRequestedSnap) {
    setPrevRequestedSnap(null)
  }

  const scrollBodyRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{
    active: boolean
    tracking: boolean
    fromBody: boolean
    startX: number
    startY: number
    startTime: number
    startTranslateY: number
    lastY: number
    lastTime: number
    velocityY: number
  } | null>(null)

  const maxSheetHeight = Math.max(320, Math.round(viewportHeight * FULL_HEIGHT_RATIO))
  const halfHeight = Math.min(maxSheetHeight, Math.round(viewportHeight * HALF_HEIGHT_RATIO))
  const peekHeight = Math.min(halfHeight - 40, PEEK_HEIGHT_PX)

  const getTranslateForSnap = useCallback(
    (targetSnap: SheetSnapPoint): number => {
      if (targetSnap === 'full') return 0
      if (targetSnap === 'half') return Math.max(0, maxSheetHeight - halfHeight)
      return Math.max(0, maxSheetHeight - peekHeight)
    },
    [maxSheetHeight, halfHeight, peekHeight],
  )

  const settledTranslateY = getTranslateForSnap(snap)
  const currentTranslateY = dragTranslateY ?? settledTranslateY

  // Animate entrance smoothly from bottom when opened
  useEffect(() => {
    if (!open || !isCompact) return
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setEntered(true)
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [open, isCompact])

  // Reset details scroll position when inspecting a new entity/place
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0
    }
  }, [itemKey])

  // Only lock background page scroll when expanded all the way to Full screen
  // Uses the shared reference-counted lock so unmounting alongside full-bleed Map/Graph pages
  // never restores a stale `hidden` overflow value onto the next route.
  useEffect(() => {
    if (!open || !isCompact || snap !== 'full') return
    return lockBodyScroll()
  }, [open, isCompact, snap])

  // Escape collapses Full screen back to Peek
  useEffect(() => {
    if (!open || !isCompact) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (snap === 'full') {
        e.preventDefault()
        setSnap('peek')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isCompact, snap])

  const finishDrag = useCallback(
    (finalTranslateY: number, velocityY: number) => {
      const fullY = getTranslateForSnap('full')
      const halfY = getTranslateForSnap('half')
      const peekY = getTranslateForSnap('peek')

      setDragTranslateY(null)

      // Fast upward flick -> step up one snap
      if (velocityY < -VELOCITY_SNAP_PX_PER_MS) {
        hapticTap()
        setSnap((prev) => (prev === 'peek' ? 'half' : 'full'))
        return
      }

      // Fast downward flick -> step down one snap or dismiss from peek
      if (velocityY > VELOCITY_SNAP_PX_PER_MS) {
        hapticTap()
        if (snap === 'full') {
          setSnap('half')
        } else if (snap === 'half') {
          setSnap('peek')
        } else {
          onClose()
        }
        return
      }

      // Dragged significantly below Peek -> dismiss
      if (finalTranslateY > peekY + 72) {
        hapticTap()
        onClose()
        return
      }

      // Otherwise snap to nearest stop
      const stops: Array<{ id: SheetSnapPoint; y: number }> = [
        { id: 'full', y: fullY },
        { id: 'half', y: halfY },
        { id: 'peek', y: peekY },
      ]
      let nearest = stops[0]
      let minDist = Math.abs(finalTranslateY - nearest.y)
      for (let i = 1; i < stops.length; i += 1) {
        const dist = Math.abs(finalTranslateY - stops[i].y)
        if (dist < minDist) {
          minDist = dist
          nearest = stops[i]
        }
      }
      if (nearest.id !== snap) hapticTap()
      setSnap(nearest.id)
    },
    [getTranslateForSnap, onClose, snap],
  )

  const beginTouchOrPointer = (clientX: number, clientY: number, fromBody: boolean) => {
    const now = performance.now()
    dragStateRef.current = {
      active: false,
      tracking: true,
      fromBody,
      startX: clientX,
      startY: clientY,
      startTime: now,
      startTranslateY: settledTranslateY,
      lastY: clientY,
      lastTime: now,
      velocityY: 0,
    }
  }

  const moveHandlerRef = useRef<
    (clientX: number, clientY: number, preventDefault?: () => void) => void
  >(() => {})
  const endHandlerRef = useRef<() => void>(() => {})

  const moveTouchOrPointer = (clientX: number, clientY: number, preventDefault?: () => void) => {
    const state = dragStateRef.current
    if (!state || !state.tracking) return

    const dx = clientX - state.startX
    const dy = clientY - state.startY

    if (!state.active) {
      if (Math.abs(dy) < DRAG_ACTIVATION_PX && Math.abs(dx) < DRAG_ACTIVATION_PX) {
        return
      }
      // Horizontal gesture -> bail out so horizontal controls/scroll work normally
      if (Math.abs(dx) > Math.abs(dy)) {
        state.tracking = false
        return
      }

      // If dragging inside the scrollable details body when expanded, yield to native scroll
      // unless at the very top pulling down, or content doesn't scroll and pulling up from Half
      if (state.fromBody && snap !== 'peek') {
        const el = scrollBodyRef.current
        const atTop = !el || el.scrollTop <= 1
        const hasOverflow = el ? el.scrollHeight > el.clientHeight + 2 : false

        if (dy < 0) {
          // Swiping up inside details: let native scroll happen if content overflows (or already full)
          if (hasOverflow || snap === 'full') {
            state.tracking = false
            return
          }
        } else if (!atTop) {
          // Swiping down while scrolled down: let native scroll happen
          state.tracking = false
          return
        }
      }

      state.active = true
      state.startY = clientY
      state.lastY = clientY
      state.lastTime = performance.now()
    }

    preventDefault?.()

    const now = performance.now()
    const dt = Math.max(1, now - state.lastTime)
    const instantVelocity = (clientY - state.lastY) / dt
    state.velocityY = state.velocityY * 0.4 + instantVelocity * 0.6
    state.lastY = clientY
    state.lastTime = now

    const rawNext = state.startTranslateY + (clientY - state.startY)
    // Allow subtle rubber-band above 0, full downward travel to dismiss
    const clamped = rawNext < 0 ? rawNext * 0.2 : Math.min(maxSheetHeight, rawNext)
    setDragTranslateY(clamped)
  }

  const endTouchOrPointer = () => {
    const state = dragStateRef.current
    dragStateRef.current = null
    if (!state || !state.active) return

    const finalY = Math.max(
      0,
      Math.min(maxSheetHeight, state.startTranslateY + (state.lastY - state.startY)),
    )
    finishDrag(finalY, state.velocityY)
  }

  useEffect(() => {
    moveHandlerRef.current = moveTouchOrPointer
    endHandlerRef.current = endTouchOrPointer
  })

  // Handle mouse drag for desktop-narrow / devtools testing as well
  useEffect(() => {
    if (!open || !isCompact) return

    const onWindowMouseMove = (e: MouseEvent) => {
      if (!dragStateRef.current?.tracking) return
      moveHandlerRef.current(e.clientX, e.clientY, () => e.preventDefault())
    }
    const onWindowMouseUp = () => {
      if (!dragStateRef.current) return
      endHandlerRef.current()
    }

    window.addEventListener('mousemove', onWindowMouseMove)
    window.addEventListener('mouseup', onWindowMouseUp)
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove)
      window.removeEventListener('mouseup', onWindowMouseUp)
    }
  }, [open, isCompact])

  // Non-passive touchmove on the scroll container so pulling down from scrollTop === 0
  // smoothly drags the drawer without triggering iOS rubber-band / pull-to-refresh.
  useEffect(() => {
    if (!open || !isCompact) return
    const el = scrollBodyRef.current
    if (!el) return

    const onNativeTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !dragStateRef.current?.tracking) return
      moveHandlerRef.current(e.touches[0].clientX, e.touches[0].clientY, () => {
        if (e.cancelable) e.preventDefault()
      })
    }

    el.addEventListener('touchmove', onNativeTouchMove, { passive: false })
    return () => {
      el.removeEventListener('touchmove', onNativeTouchMove)
    }
  }, [open, isCompact])

  if (!open || !isCompact || typeof document === 'undefined') return null

  const isPeek = snap === 'peek'
  const isFull = snap === 'full'
  const isDragging = dragTranslateY !== null

  // Exact visible height when settled so the scroll container + scrollbar sit cleanly on-screen
  // with zero off-screen clipping; expands to full sheet height while dragging so details reveal live.
  const innerViewportHeight = isDragging
    ? maxSheetHeight
    : Math.max(peekHeight, maxSheetHeight - settledTranslateY)

  const cycleExpand = () => {
    hapticTap()
    if (isPeek) setSnap('half')
    else if (snap === 'half') setSnap('full')
    else setSnap('peek')
  }

  return createPortal(
    <>
      {/* Dimmed backdrop ONLY in Full screen — completely absent in Peek & Half so the page stays 100% interactive */}
      {isFull && (
        <div
          aria-hidden="true"
          onClick={() => {
            hapticTap()
            setSnap('peek')
          }}
          className="fixed inset-0 z-[47] bg-black/45 backdrop-blur-[1px] transition-opacity duration-200"
        />
      )}

      <section
        role={isFull ? 'dialog' : 'region'}
        aria-modal={isFull || undefined}
        aria-label={title}
        style={{
          height: `${maxSheetHeight}px`,
          transform: entered
            ? `translate3d(0, ${currentTranslateY}px, 0)`
            : `translate3d(0, ${maxSheetHeight}px, 0)`,
          transition: isDragging
            ? 'none'
            : 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        className="fixed inset-x-0 bottom-0 z-[48] flex flex-col rounded-t-2xl border-t border-border/85 bg-card/98 shadow-[0_-8px_32px_rgba(0,0,0,0.18)] backdrop-blur-md outline-none will-change-transform"
      >
        <div
          style={{ height: `${innerViewportHeight}px` }}
          className="flex min-h-0 flex-col"
        >
          {/* Drag Handle + Summary Zone */}
          <div
            onTouchStart={(e) => {
              if (e.touches.length !== 1 || isEditableTarget(e.target)) return
              beginTouchOrPointer(e.touches[0].clientX, e.touches[0].clientY, false)
            }}
            onTouchMove={(e) => {
              if (e.touches.length !== 1) return
              moveTouchOrPointer(e.touches[0].clientX, e.touches[0].clientY, () => {
                if (e.cancelable) e.preventDefault()
              })
            }}
            onTouchEnd={endTouchOrPointer}
            onTouchCancel={endTouchOrPointer}
            onMouseDown={(e) => {
              if (e.button !== 0 || isEditableTarget(e.target)) return
              beginTouchOrPointer(e.clientX, e.clientY, false)
            }}
            className="shrink-0 select-none touch-none"
          >
            {/* Drag Handle + Quick Expand / Close Chrome */}
            <div className="flex items-center justify-between px-4 pb-1 pt-2">
              <button
                type="button"
                onClick={cycleExpand}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label={isFull ? 'Collapse details drawer' : 'Expand details drawer'}
              >
                {isFull ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Collapse</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isPeek ? 'More' : 'Full screen'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={cycleExpand}
                className="flex h-9 w-16 cursor-pointer items-center justify-center rounded-full"
                aria-label={isFull ? 'Collapse details drawer' : 'Expand details drawer'}
              >
                <span
                  className="h-1.5 w-11 rounded-full bg-muted-foreground/30"
                  aria-hidden="true"
                />
              </button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-muted-foreground hover:text-foreground"
                aria-label={`Close ${title}`}
                onClick={() => {
                  hapticTap()
                  onClose()
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Persistent Peek Summary Header */}
            <div key={itemKey ?? 'summary'} className="px-4 pb-3">
              {summary}
            </div>
          </div>

          {/* Expandable Details Body — exact visible height when settled so scroll & bottom padding are crisp */}
          <div
            ref={scrollBodyRef}
            onTouchStart={(e) => {
              if (e.touches.length !== 1 || isEditableTarget(e.target)) return
              beginTouchOrPointer(e.touches[0].clientX, e.touches[0].clientY, true)
            }}
            onTouchEnd={endTouchOrPointer}
            onTouchCancel={endTouchOrPointer}
            className={cn(
              'min-h-0 flex-1 border-t border-border/65 px-4 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]',
              isPeek
                ? 'touch-none overflow-hidden opacity-85'
                : 'touch-pan-y overflow-y-auto overscroll-contain opacity-100',
            )}
          >
            {details}
          </div>
        </div>
      </section>
    </>,
    document.body,
  )
}

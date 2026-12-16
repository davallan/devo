import { useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { refreshPwaAndReload } from '@/lib/pwaUpdate'
import { isBodyScrollLocked } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

const TRIGGER_THRESHOLD_PX = 68
const MAX_PULL_PX = 104
const PULL_DAMPING = 0.45
const LOCK_DISTANCE_PX = 8

function hasScrolledAncestor(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node)
    const overflowY = style.overflowY
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1 &&
      node.scrollTop > 0
    ) {
      return true
    }
    node = node.parentElement
  }
  return false
}

function shouldIgnorePullTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (
    target.closest(
      '[role="dialog"], [role="menu"], input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-pull-refresh]',
    )
  ) {
    return true
  }
  return hasScrolledAncestor(target)
}

interface PullToUpdateProps {
  disabled?: boolean
}

/**
 * Global pull-down gesture from the top of the page that clears the PWA cache
 * and reloads to pull the latest app updates.
 */
export function PullToUpdate({ disabled = false }: PullToUpdateProps) {
  const [pullDistance, setPullDistance] = useState(0)
  const [isUpdating, setIsUpdating] = useState(false)

  const stateRef = useRef<{
    startX: number
    startY: number
    lock: 'pull' | 'ignore' | null
    crossedThreshold: boolean
    pullDistance: number
  } | null>(null)
  const isUpdatingRef = useRef(isUpdating)
  useEffect(() => {
    isUpdatingRef.current = isUpdating
  }, [isUpdating])

  useEffect(() => {
    if (disabled) {
      stateRef.current = null
      const rafId = window.requestAnimationFrame(() => setPullDistance(0))
      return () => window.cancelAnimationFrame(rafId)
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (isUpdatingRef.current || e.touches.length !== 1) {
        stateRef.current = null
        return
      }
      if (window.scrollY > 0 || isBodyScrollLocked() || shouldIgnorePullTarget(e.target)) {
        stateRef.current = null
        return
      }
      const touch = e.touches[0]
      stateRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        lock: null,
        crossedThreshold: false,
        pullDistance: 0,
      }
    }

    const handleTouchMove = (e: TouchEvent) => {
      const state = stateRef.current
      if (!state || state.lock === 'ignore' || isUpdatingRef.current || e.touches.length !== 1) {
        return
      }
      if (window.scrollY > 0) {
        state.lock = 'ignore'
        if (state.pullDistance !== 0) {
          state.pullDistance = 0
          setPullDistance(0)
        }
        return
      }

      const touch = e.touches[0]
      const dx = touch.clientX - state.startX
      const dy = touch.clientY - state.startY

      if (state.lock === null) {
        if (Math.hypot(dx, dy) < LOCK_DISTANCE_PX) return
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
          state.lock = 'ignore'
          return
        }
        state.lock = 'pull'
      }

      if (dy <= 0) {
        state.pullDistance = 0
        setPullDistance(0)
        return
      }

      const damped = Math.min(MAX_PULL_PX, dy * PULL_DAMPING)
      if (damped > 4 && e.cancelable) {
        e.preventDefault()
      }

      const ready = damped >= TRIGGER_THRESHOLD_PX
      if (ready && !state.crossedThreshold) {
        state.crossedThreshold = true
        hapticTap()
      } else if (!ready && state.crossedThreshold) {
        state.crossedThreshold = false
      }

      state.pullDistance = damped
      setPullDistance(damped)
    }

    const handleTouchEnd = () => {
      const state = stateRef.current
      stateRef.current = null
      if (!state || state.lock !== 'pull' || isUpdatingRef.current) {
        setPullDistance(0)
        return
      }

      if (state.pullDistance >= TRIGGER_THRESHOLD_PX) {
        hapticSuccess()
        setIsUpdating(true)
        setPullDistance(TRIGGER_THRESHOLD_PX * 0.75)
        void refreshPwaAndReload()
        return
      }

      setPullDistance(0)
    }

    document.addEventListener('touchstart', handleTouchStart, { passive: true })
    document.addEventListener('touchmove', handleTouchMove, { passive: false })
    document.addEventListener('touchend', handleTouchEnd, { passive: true })
    document.addEventListener('touchcancel', handleTouchEnd, { passive: true })

    return () => {
      document.removeEventListener('touchstart', handleTouchStart)
      document.removeEventListener('touchmove', handleTouchMove)
      document.removeEventListener('touchend', handleTouchEnd)
      document.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [disabled])

  const isVisible = isUpdating || pullDistance > 6
  const progress = Math.min(1, pullDistance / TRIGGER_THRESHOLD_PX)
  const isReady = pullDistance >= TRIGGER_THRESHOLD_PX

  if (!isVisible) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(0.5rem+env(safe-area-inset-top,0px))] z-50 flex justify-center px-4"
    >
      <div
        style={{
          transform: `translate3d(0, ${Math.max(0, pullDistance - 24)}px, 0) scale(${0.92 + progress * 0.08})`,
          opacity: isUpdating ? 1 : Math.min(1, progress * 1.15),
        }}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border bg-popover/95 px-3.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md',
          isReady && 'border-primary/40',
        )}
      >
        {isUpdating ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <RefreshCw
            className={cn(
              'h-3.5 w-3.5 transition-colors',
              isReady ? 'text-primary' : 'text-muted-foreground',
            )}
            style={{ transform: `rotate(${Math.round(progress * 180)}deg)` }}
            aria-hidden="true"
          />
        )}
        <span>
          {isUpdating
            ? 'Updating app…'
            : isReady
              ? 'Release to update app'
              : 'Pull to check for updates'}
        </span>
      </div>
    </div>
  )
}

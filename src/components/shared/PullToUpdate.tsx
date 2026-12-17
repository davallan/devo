import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Loader2, RefreshCw, X } from 'lucide-react'
import { useAppUpdateStatus } from '@/hooks/useAppUpdateStatus'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import {
  checkForAppUpdate,
  dismissAppUpdateStatus,
  reloadToApplyUpdate,
} from '@/lib/pwaUpdate'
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
 * Global pull-down gesture from the top of the page and floating status pill for
 * background app update checks (no jarring full-screen reload unless an update is ready).
 */
export function PullToUpdate({ disabled = false }: PullToUpdateProps) {
  const updateStatus = useAppUpdateStatus()
  const [pullDistance, setPullDistance] = useState(0)

  const stateRef = useRef<{
    startX: number
    startY: number
    lock: 'pull' | 'ignore' | null
    crossedThreshold: boolean
    pullDistance: number
  } | null>(null)
  const isCheckingRef = useRef(updateStatus === 'checking')
  useEffect(() => {
    isCheckingRef.current = updateStatus === 'checking'
  }, [updateStatus])

  useEffect(() => {
    if (disabled) {
      stateRef.current = null
      const rafId = window.requestAnimationFrame(() => setPullDistance(0))
      return () => window.cancelAnimationFrame(rafId)
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (isCheckingRef.current || e.touches.length !== 1) {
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
      if (!state || state.lock === 'ignore' || isCheckingRef.current || e.touches.length !== 1) {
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
      if (!state || state.lock !== 'pull' || isCheckingRef.current) {
        setPullDistance(0)
        return
      }

      if (state.pullDistance >= TRIGGER_THRESHOLD_PX) {
        hapticSuccess()
        setPullDistance(0)
        void checkForAppUpdate()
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

  const isPulling = pullDistance > 6
  const hasStatus = updateStatus !== 'idle'
  if (!isPulling && !hasStatus) return null

  const progress = Math.min(1, pullDistance / TRIGGER_THRESHOLD_PX)
  const isReadyToTrigger = pullDistance >= TRIGGER_THRESHOLD_PX
  const translateY = isPulling ? Math.max(0, pullDistance - 24) : 8

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(0.5rem+env(safe-area-inset-top,0px))] z-50 flex justify-center px-4"
    >
      <div
        style={{
          transform: `translate3d(0, ${translateY}px, 0) scale(${isPulling ? 0.92 + progress * 0.08 : 1})`,
          opacity: isPulling ? Math.min(1, progress * 1.15) : 1,
        }}
        className={cn(
          'pointer-events-auto inline-flex items-center gap-2 rounded-full border bg-popover/95 px-3.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md transition-[opacity,transform] duration-150',
          (isReadyToTrigger || updateStatus === 'update-ready') && 'border-primary/40',
        )}
      >
        {updateStatus === 'checking' ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
            <span>Checking for updates…</span>
          </>
        ) : updateStatus === 'update-ready' ? (
          <>
            <RefreshCw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Update ready</span>
            <button
              type="button"
              onClick={() => {
                hapticTap()
                reloadToApplyUpdate()
              }}
              className="ml-0.5 cursor-pointer rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap()
                dismissAppUpdateStatus()
              }}
              aria-label="Dismiss update notification"
              className="-mr-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </>
        ) : updateStatus === 'up-to-date' ? (
          <>
            <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Up to date</span>
          </>
        ) : updateStatus === 'error' ? (
          <>
            <AlertCircle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
            <span>Could not check for updates</span>
          </>
        ) : (
          <>
            <RefreshCw
              className={cn(
                'h-3.5 w-3.5 transition-colors',
                isReadyToTrigger ? 'text-primary' : 'text-muted-foreground',
              )}
              style={{ transform: `rotate(${Math.round(progress * 180)}deg)` }}
              aria-hidden="true"
            />
            <span>
              {isReadyToTrigger ? 'Release to check for updates' : 'Pull to check for updates'}
            </span>
          </>
        )}
      </div>
    </div>
  )
}

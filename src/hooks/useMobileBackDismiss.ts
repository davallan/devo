import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from '@tanstack/react-router'

interface CloseWatcherInstance {
  addEventListener: (type: 'close', listener: () => void) => void
  destroy: () => void
}

type WindowWithCloseWatcher = Window & {
  CloseWatcher?: new () => CloseWatcherInstance
}

const EDGE_SWIPE_START_MAX_X = 28
const EDGE_SWIPE_MIN_DISTANCE_X = 56
const EDGE_SWIPE_MAX_VERTICAL_DRIFT = 40

/**
 * Intercepts mobile back navigation (browser/PWA edge-swipe back, Android system back
 * via CloseWatcher, and fallback left-edge swipe when there is no prior history entry)
 * and dismisses an open full-screen overlay instead of navigating away.
 */
export function useMobileBackDismiss(enabled: boolean, onDismiss: () => void): void {
  const onDismissRef = useRef(onDismiss)
  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])

  const shouldBlockFn = useCallback(({ action }: { action: string }) => {
    if (action === 'BACK') {
      onDismissRef.current()
      return true
    }
    return false
  }, [])

  useBlocker({
    disabled: !enabled,
    enableBeforeUnload: false,
    shouldBlockFn,
  })

  useEffect(() => {
    if (!enabled) return
    const CloseWatcherCtor = (window as WindowWithCloseWatcher).CloseWatcher
    if (typeof CloseWatcherCtor !== 'function') return

    let watcher: CloseWatcherInstance | null = null
    try {
      watcher = new CloseWatcherCtor()
      watcher.addEventListener('close', () => {
        onDismissRef.current()
      })
    } catch {
      return
    }

    return () => {
      watcher?.destroy()
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    let tracking: {
      startX: number
      startY: number
      lastX: number
      lastY: number
    } | null = null

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        tracking = null
        return
      }
      const touch = event.touches[0]
      if (touch.clientX > EDGE_SWIPE_START_MAX_X) {
        tracking = null
        return
      }
      if (event.target instanceof Element && event.target.closest('[role="slider"]')) {
        tracking = null
        return
      }
      tracking = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
      }
    }

    const handleTouchMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1) return
      const touch = event.touches[0]
      tracking.lastX = touch.clientX
      tracking.lastY = touch.clientY
      const dx = tracking.lastX - tracking.startX
      const dy = Math.abs(tracking.lastY - tracking.startY)
      if (dy > EDGE_SWIPE_MAX_VERTICAL_DRIFT && dy > dx) {
        tracking = null
      }
    }

    const handleTouchEnd = (event: TouchEvent) => {
      if (!tracking) return
      const endTouch = event.changedTouches[0]
      const endX = endTouch ? endTouch.clientX : tracking.lastX
      const endY = endTouch ? endTouch.clientY : tracking.lastY
      const dx = endX - tracking.startX
      const dy = Math.abs(endY - tracking.startY)
      tracking = null
      if (dx >= EDGE_SWIPE_MIN_DISTANCE_X && dx > dy * 1.5) {
        onDismissRef.current()
      }
    }

    const handleTouchCancel = () => {
      tracking = null
    }

    window.addEventListener('touchstart', handleTouchStart, { passive: true })
    window.addEventListener('touchmove', handleTouchMove, { passive: true })
    window.addEventListener('touchend', handleTouchEnd, { passive: true })
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true })

    return () => {
      window.removeEventListener('touchstart', handleTouchStart)
      window.removeEventListener('touchmove', handleTouchMove)
      window.removeEventListener('touchend', handleTouchEnd)
      window.removeEventListener('touchcancel', handleTouchCancel)
    }
  }, [enabled])
}

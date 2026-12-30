import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from '@tanstack/react-router'

interface CloseWatcherInstance {
  addEventListener: (type: 'close', listener: () => void) => void
  destroy: () => void
}

type WindowWithCloseWatcher = Window & {
  CloseWatcher?: new () => CloseWatcherInstance
}

const EDGE_SWIPE_START_MAX_X = 24
const EDGE_SWIPE_MIN_DISTANCE_X = 56
const EDGE_SWIPE_MAX_VERTICAL_DRIFT = 40
const TAP_SLOP_PX = 10

/**
 * Intercepts mobile back navigation (iOS edge-swipe, Android system back via
 * CloseWatcher, and browser back via TanStack Router's useBlocker) and dismisses
 * an open full-screen overlay instead of navigating away.
 */
export function useMobileBackDismiss(enabled: boolean, onDismiss: () => void): void {
  const onDismissRef = useRef(onDismiss)
  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])

  const shouldBlockFn = useCallback(({ action }: { action: string }) => {
    if (action === 'BACK') {
      // Defer dismissal past TanStack Router's synchronous history.go(1) restore
      // so WebKit does not abort/freeze CSS opacity transitions on the underlying page.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          onDismissRef.current()
        })
      })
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
      preventedDefault: boolean
      target: HTMLElement | null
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
      let preventedDefault = false
      if (event.cancelable) {
        // Prevent iOS Safari's native edge-swipe back transition from starting,
        // avoiding the previous-page snapshot flash and WebKit opacity transition freeze.
        event.preventDefault()
        preventedDefault = true
      }
      tracking = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        preventedDefault,
        target: event.target instanceof HTMLElement ? event.target : null,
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
      const current = tracking
      tracking = null

      const endTouch = event.changedTouches[0]
      const endX = endTouch ? endTouch.clientX : current.lastX
      const endY = endTouch ? endTouch.clientY : current.lastY
      const dx = endX - current.startX
      const dy = Math.abs(endY - current.startY)

      if (dx >= EDGE_SWIPE_MIN_DISTANCE_X && dx > dy * 1.5) {
        onDismissRef.current()
        return
      }

      if (
        current.preventedDefault &&
        Math.abs(dx) < TAP_SLOP_PX &&
        dy < TAP_SLOP_PX &&
        current.target
      ) {
        if (current.target instanceof HTMLInputElement || current.target instanceof HTMLTextAreaElement) {
          current.target.focus()
        } else {
          current.target.click()
        }
      }
    }

    const handleTouchCancel = () => {
      tracking = null
    }

    window.addEventListener('touchstart', handleTouchStart, { passive: false })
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

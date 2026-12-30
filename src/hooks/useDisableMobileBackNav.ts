import { useCallback, useEffect } from 'react'
import { useBlocker } from '@tanstack/react-router'

interface CloseWatcherInstance {
  addEventListener: (type: 'cancel' | 'close', listener: (event: Event) => void) => void
  destroy: () => void
}

type WindowWithCloseWatcher = Window & {
  CloseWatcher?: new () => CloseWatcherInstance
}

const EDGE_SWIPE_START_MAX_X = 24
const TAP_SLOP_PX = 10

/**
 * Disables mobile back navigation (iOS left-edge swipe, Android system back via
 * CloseWatcher, and browser back via TanStack Router's useBlocker) while a
 * full-screen mobile overlay is open.
 */
export function useDisableMobileBackNav(enabled: boolean): void {
  const shouldBlockFn = useCallback(({ action }: { action: string }) => {
    return action === 'BACK'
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

    let active = true
    let watcher: CloseWatcherInstance | null = null

    const armWatcher = () => {
      if (!active) return
      try {
        const nextWatcher = new CloseWatcherCtor()
        nextWatcher.addEventListener('cancel', (event) => {
          if (event.cancelable) {
            event.preventDefault()
          }
        })
        nextWatcher.addEventListener('close', () => {
          if (watcher === nextWatcher) {
            watcher = null
          }
          armWatcher()
        })
        watcher = nextWatcher
      } catch {
        watcher = null
      }
    }

    armWatcher()

    return () => {
      active = false
      watcher?.destroy()
      watcher = null
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    let edgeTouch: {
      startX: number
      startY: number
      target: HTMLElement | null
    } | null = null

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        edgeTouch = null
        return
      }
      const touch = event.touches[0]
      if (touch.clientX > EDGE_SWIPE_START_MAX_X) {
        edgeTouch = null
        return
      }
      if (event.target instanceof Element && event.target.closest('[role="slider"]')) {
        edgeTouch = null
        return
      }
      if (event.cancelable) {
        event.preventDefault()
        edgeTouch = {
          startX: touch.clientX,
          startY: touch.clientY,
          target: event.target instanceof HTMLElement ? event.target : null,
        }
      }
    }

    const handleTouchEnd = (event: TouchEvent) => {
      if (!edgeTouch) return
      const current = edgeTouch
      edgeTouch = null

      const endTouch = event.changedTouches[0]
      if (!endTouch || !current.target) return

      const dx = Math.abs(endTouch.clientX - current.startX)
      const dy = Math.abs(endTouch.clientY - current.startY)
      if (dx < TAP_SLOP_PX && dy < TAP_SLOP_PX) {
        if (
          current.target instanceof HTMLInputElement ||
          current.target instanceof HTMLTextAreaElement
        ) {
          current.target.focus()
        } else {
          current.target.click()
        }
      }
    }

    const handleTouchCancel = () => {
      edgeTouch = null
    }

    window.addEventListener('touchstart', handleTouchStart, { passive: false })
    window.addEventListener('touchend', handleTouchEnd, { passive: true })
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true })

    return () => {
      window.removeEventListener('touchstart', handleTouchStart)
      window.removeEventListener('touchend', handleTouchEnd)
      window.removeEventListener('touchcancel', handleTouchCancel)
    }
  }, [enabled])
}

import { useEffect } from 'react'

function isFullscreenPwa(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: fullscreen)').matches
  )
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  return target.closest('input, textarea, select, [contenteditable="true"]') !== null
}

/**
 * After returning from background in a `display: fullscreen` PWA, arms a
 * one-shot capture listener on the next tap (`touchend` / `click`) to re-enter
 * fullscreen via the Fullscreen API (`navigationUI: 'hide'`).
 */
export function useResumeFullscreen(): void {
  useEffect(() => {
    if (!isFullscreenPwa() || !document.fullscreenEnabled) {
      return
    }

    const root = document.documentElement
    if (typeof root.requestFullscreen !== 'function') {
      return
    }

    let wasBackgrounded = false
    let armed = false
    let requestInFlight = false
    let listenersAttached = false

    const detachTapListeners = () => {
      if (!listenersAttached) {
        return
      }
      document.removeEventListener('touchend', handleTap, true)
      document.removeEventListener('click', handleTap, true)
      listenersAttached = false
    }

    const disarm = () => {
      armed = false
      requestInFlight = false
      detachTapListeners()
    }

    const handleTap = (event: Event) => {
      if (!armed || requestInFlight) {
        return
      }
      if (document.visibilityState !== 'visible') {
        disarm()
        return
      }
      if (document.fullscreenElement) {
        disarm()
        return
      }
      if (isEditableTarget(event.target)) {
        return
      }

      requestInFlight = true
      Promise.resolve(root.requestFullscreen({ navigationUI: 'hide' }))
        .then(() => {
          disarm()
        })
        .catch(() => {
          // Non-activating gestures (like scroll-end touches) stay armed for the next tap.
          requestInFlight = false
        })
    }

    const arm = () => {
      if (document.visibilityState !== 'visible' || document.fullscreenElement) {
        return
      }
      armed = true
      if (!listenersAttached) {
        document.addEventListener('touchend', handleTap, { capture: true, passive: true })
        document.addEventListener('click', handleTap, { capture: true, passive: true })
        listenersAttached = true
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        wasBackgrounded = true
        disarm()
        return
      }
      if (document.visibilityState === 'visible' && wasBackgrounded) {
        wasBackgrounded = false
        arm()
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        wasBackgrounded = false
        arm()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      disarm()
    }
  }, [])
}

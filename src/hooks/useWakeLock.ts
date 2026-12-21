import { useEffect, useState } from 'react'

const INTERACTION_EVENTS: ReadonlyArray<keyof WindowEventMap> = [
  'pointerdown',
  'touchstart',
  'keydown',
  'wheel',
  'scroll',
]
const RESET_THROTTLE_MS = 1_000
export const DEFAULT_READER_WAKE_LOCK_MS = 10 * 60 * 1000

/**
 * Acquires a Screen Wake Lock while `enabled` is true and the page is visible,
 * releasing it automatically when disabled, hidden, or unmounted.
 */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return
    }

    let cancelled = false
    let isRequesting = false
    let sentinel: WakeLockSentinel | null = null

    const releaseWakeLock = async () => {
      if (!sentinel) return
      const current = sentinel
      sentinel = null
      try {
        await current.release()
      } catch {
        // Ignore release errors if already released
      }
    }

    const requestWakeLock = async () => {
      if (cancelled || isRequesting || document.visibilityState !== 'visible' || sentinel) {
        return
      }
      isRequesting = true
      try {
        const acquired = await navigator.wakeLock.request('screen')
        if (cancelled || document.visibilityState !== 'visible' || sentinel !== null) {
          await acquired.release().catch(() => undefined)
          return
        }
        sentinel = acquired
        acquired.addEventListener('release', () => {
          if (sentinel === acquired) {
            sentinel = null
          }
        })
      } catch {
        // Wake lock request can fail (e.g., low battery, unsupported context, permission denied)
      } finally {
        isRequesting = false
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock()
      } else {
        void releaseWakeLock()
      }
    }

    void requestWakeLock()
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      void releaseWakeLock()
    }
  }, [enabled])
}

/**
 * Keeps the screen awake while `enabled` is true for up to `timeoutMs` (default 10 minutes)
 * of inactivity, resetting the countdown on user interaction and releasing automatically
 * when idle, hidden, disabled, or unmounted.
 */
export function useIdleWakeLock(
  enabled: boolean,
  timeoutMs: number = DEFAULT_READER_WAKE_LOCK_MS,
): void {
  const [awake, setAwake] = useState(enabled)

  useEffect(() => {
    if (!enabled || timeoutMs <= 0 || typeof window === 'undefined') {
      return
    }

    let timerId: number | null = null
    let lastResetAt = 0

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
    }

    const scheduleRelease = () => {
      clearTimer()
      if (document.visibilityState !== 'visible') return
      timerId = window.setTimeout(() => {
        timerId = null
        setAwake(false)
      }, timeoutMs)
    }

    const resetActivity = (force = false) => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (!force && now - lastResetAt < RESET_THROTTLE_MS && timerId !== null) {
        return
      }
      lastResetAt = now
      setAwake(true)
      scheduleRelease()
    }

    const handleInteraction = () => {
      resetActivity(false)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resetActivity(true)
      } else {
        clearTimer()
      }
    }

    resetActivity(true)
    for (const evt of INTERACTION_EVENTS) {
      window.addEventListener(evt, handleInteraction, { passive: true, capture: true })
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearTimer()
      for (const evt of INTERACTION_EVENTS) {
        window.removeEventListener(evt, handleInteraction, { capture: true })
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [enabled, timeoutMs])

  useWakeLock(enabled && awake)
}

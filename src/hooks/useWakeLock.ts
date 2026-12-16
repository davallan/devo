import { useEffect } from 'react'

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

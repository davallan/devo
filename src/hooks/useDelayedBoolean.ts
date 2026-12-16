import { useEffect, useState } from 'react'

export const DEFAULT_LOADING_DELAY_MS = 1200

/**
 * Delays flipping to `true` until `active` stays `true` for `delayMs`,
 * preventing brief loading flashes when async operations resolve quickly.
 */
export function useDelayedBoolean(active: boolean, delayMs = DEFAULT_LOADING_DELAY_MS): boolean {
  const [shown, setShown] = useState(() => active && delayMs <= 0)
  const [prevActive, setPrevActive] = useState(active)

  if (prevActive !== active) {
    setPrevActive(active)
    setShown(active && delayMs <= 0)
  }

  useEffect(() => {
    if (!active || delayMs <= 0) return
    const timer = window.setTimeout(() => {
      setShown(true)
    }, delayMs)
    return () => window.clearTimeout(timer)
  }, [active, delayMs])

  return active && shown
}

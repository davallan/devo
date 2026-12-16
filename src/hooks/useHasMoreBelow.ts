import { useEffect, useState } from 'react'

const SCROLL_BOTTOM_THRESHOLD_PX = 6

/**
 * Tracks whether a scrollable element currently has overflow content below the visible viewport.
 */
export function useHasMoreBelow(
  scrollEl: HTMLElement | null,
  observeKey?: unknown,
): boolean {
  const [hasMoreBelow, setHasMoreBelow] = useState(false)

  useEffect(() => {
    if (!scrollEl) {
      const rafId = window.requestAnimationFrame(() => setHasMoreBelow(false))
      return () => window.cancelAnimationFrame(rafId)
    }

    const measure = () => {
      const remaining = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight
      setHasMoreBelow(remaining > SCROLL_BOTTOM_THRESHOLD_PX)
    }

    const rafId = window.requestAnimationFrame(measure)
    scrollEl.addEventListener('scroll', measure, { passive: true })

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measure)
      resizeObserver.observe(scrollEl)
      for (const child of Array.from(scrollEl.children)) {
        resizeObserver.observe(child)
      }
    }

    let mutationObserver: MutationObserver | null = null
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (resizeObserver) {
          for (const child of Array.from(scrollEl.children)) {
            resizeObserver.observe(child)
          }
        }
        measure()
      })
      mutationObserver.observe(scrollEl, { childList: true, subtree: true, characterData: true })
    }

    return () => {
      window.cancelAnimationFrame(rafId)
      scrollEl.removeEventListener('scroll', measure)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
    }
  }, [scrollEl, observeKey])

  return hasMoreBelow
}

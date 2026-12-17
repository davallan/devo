import { useEffect } from 'react'
import { isBodyScrollLocked } from '@/lib/scrollLock'

const RESUME_SETTLE_DELAY_MS = 150

function isEditableElementFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) {
    return false
  }
  const tagName = active.tagName
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || active.isContentEditable
}

/**
 * Triggers a silent, zero-keyboard layout and compositor nudge when the PWA
 * returns to the foreground so Android/Chromium re-evaluates fullscreen insets.
 */
export function useResumeLayoutNudge(): void {
  useEffect(() => {
    let settleRafId: number | null = null
    let settleTimerId: number | null = null
    let revertRafId: number | null = null

    let nudgeActive = false
    let previousPaddingBottom = ''
    let didNudgeScroll = false
    let originalScrollX = 0
    let originalScrollY = 0

    const restoreNudge = () => {
      if (!nudgeActive) {
        return
      }
      const root = document.documentElement
      delete root.dataset.resumeNudge
      root.style.paddingBottom = previousPaddingBottom
      if (didNudgeScroll) {
        window.scrollTo({
          left: originalScrollX,
          top: originalScrollY,
          behavior: 'instant',
        })
      }
      nudgeActive = false
      didNudgeScroll = false
      previousPaddingBottom = ''
    }

    const clearPending = () => {
      if (settleRafId !== null) {
        window.cancelAnimationFrame(settleRafId)
        settleRafId = null
      }
      if (settleTimerId !== null) {
        window.clearTimeout(settleTimerId)
        settleTimerId = null
      }
      if (revertRafId !== null) {
        window.cancelAnimationFrame(revertRafId)
        revertRafId = null
      }
      restoreNudge()
    }

    const runNudge = () => {
      const root = document.documentElement
      previousPaddingBottom = root.style.paddingBottom
      nudgeActive = true

      // Toggle a harmless attribute and sub-pixel padding to invalidate layout/insets without focusing inputs.
      root.dataset.resumeNudge = '1'
      root.style.paddingBottom = '0.5px'
      void root.offsetHeight

      const canNudgeScroll =
        !isBodyScrollLocked() &&
        !isEditableElementFocused() &&
        root.scrollHeight > window.innerHeight + 2

      if (canNudgeScroll) {
        originalScrollX = window.scrollX
        originalScrollY = window.scrollY
        const nextY = originalScrollY > 0 ? originalScrollY - 1 : 1
        window.scrollTo({
          left: originalScrollX,
          top: nextY,
          behavior: 'instant',
        })
        didNudgeScroll = true
      } else {
        didNudgeScroll = false
      }

      revertRafId = window.requestAnimationFrame(() => {
        revertRafId = null
        restoreNudge()
      })
    }

    const scheduleNudge = () => {
      clearPending()
      settleRafId = window.requestAnimationFrame(() => {
        settleRafId = null
        settleTimerId = window.setTimeout(() => {
          settleTimerId = null
          if (document.visibilityState === 'visible') {
            runNudge()
          }
        }, RESUME_SETTLE_DELAY_MS)
      })
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        scheduleNudge()
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        scheduleNudge()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      clearPending()
    }
  }, [])
}

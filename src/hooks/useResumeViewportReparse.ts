import { useEffect } from 'react'

const RESUME_SETTLE_DELAY_MS = 150

function isFullscreenPwa(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: fullscreen)').matches
  )
}

function isEditableElementFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) {
    return false
  }
  const tagName = active.tagName
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || active.isContentEditable
}

function buildTransientViewportContent(baseContent: string): string {
  let next = baseContent
    .replace(/viewport-fit\s*=\s*cover/i, 'viewport-fit=auto')
    .replace(/interactive-widget\s*=\s*resizes-content/i, 'interactive-widget=resizes-visual')

  if (next === baseContent) {
    next = `${baseContent}, maximum-scale=1.0001`
  }
  return next
}

/**
 * After returning from background in a `display: fullscreen` PWA, briefly
 * toggles the `<meta name="viewport">` tokens across animation frames so
 * Chromium re-parses viewport-fit and interactive-widget insets without
 * focusing inputs or reloading the page.
 */
export function useResumeViewportReparse(): void {
  useEffect(() => {
    if (!isFullscreenPwa()) {
      return
    }

    const viewportMeta = document.querySelector('meta[name="viewport"]')
    if (!(viewportMeta instanceof HTMLMetaElement)) {
      return
    }

    const originalContent = viewportMeta.getAttribute('content')
    if (!originalContent) {
      return
    }

    const transientContent = buildTransientViewportContent(originalContent)

    let wasBackgrounded = false
    let settleRafId: number | null = null
    let settleTimerId: number | null = null
    let restoreWaitRafId: number | null = null
    let restoreCommitRafId: number | null = null
    let isReparsing = false

    const restoreMeta = () => {
      if (!isReparsing) {
        return
      }
      viewportMeta.setAttribute('content', originalContent)
      isReparsing = false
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
      if (restoreWaitRafId !== null) {
        window.cancelAnimationFrame(restoreWaitRafId)
        restoreWaitRafId = null
      }
      if (restoreCommitRafId !== null) {
        window.cancelAnimationFrame(restoreCommitRafId)
        restoreCommitRafId = null
      }
      restoreMeta()
    }

    const runReparse = () => {
      if (document.visibilityState !== 'visible' || isEditableElementFocused()) {
        return
      }

      isReparsing = true
      viewportMeta.setAttribute('content', transientContent)

      // Wait two animation frames so Blink commits the transient viewport description before restoring.
      restoreWaitRafId = window.requestAnimationFrame(() => {
        restoreWaitRafId = null
        restoreCommitRafId = window.requestAnimationFrame(() => {
          restoreCommitRafId = null
          restoreMeta()
          window.dispatchEvent(new Event('resize'))
        })
      })
    }

    const scheduleReparse = () => {
      clearPending()
      settleRafId = window.requestAnimationFrame(() => {
        settleRafId = null
        settleTimerId = window.setTimeout(() => {
          settleTimerId = null
          runReparse()
        }, RESUME_SETTLE_DELAY_MS)
      })
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        wasBackgrounded = true
        clearPending()
        return
      }
      if (document.visibilityState === 'visible' && wasBackgrounded) {
        wasBackgrounded = false
        scheduleReparse()
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        wasBackgrounded = false
        scheduleReparse()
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

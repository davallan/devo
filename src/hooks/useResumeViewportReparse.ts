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
  // Keep viewport-fit=cover intact so safe-area insets never jump visually;
  // flipping interactive-widget forces a viewport re-parse without layout shift when no keyboard is open.
  const next = baseContent.replace(
    /interactive-widget\s*=\s*resizes-content/i,
    'interactive-widget=resizes-visual',
  )

  if (next !== baseContent) {
    return next
  }

  return `${baseContent}, interactive-widget=resizes-visual`
}

/**
 * After returning from background in a `display: fullscreen` PWA, briefly
 * toggles `interactive-widget` in `<meta name="viewport">` across an animation
 * frame so Chromium re-parses the viewport without shifting safe-area insets,
 * focusing inputs, or reloading the page.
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
    let restoreRafId: number | null = null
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
      if (restoreRafId !== null) {
        window.cancelAnimationFrame(restoreRafId)
        restoreRafId = null
      }
      restoreMeta()
    }

    const runReparse = () => {
      if (document.visibilityState !== 'visible' || isEditableElementFocused()) {
        return
      }

      isReparsing = true
      viewportMeta.setAttribute('content', transientContent)

      restoreRafId = window.requestAnimationFrame(() => {
        restoreRafId = null
        restoreMeta()
        window.dispatchEvent(new Event('resize'))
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

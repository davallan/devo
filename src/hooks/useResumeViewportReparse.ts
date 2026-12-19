import { useEffect } from 'react'

const RESUME_SETTLE_DELAY_MS = 150
const VEIL_FADE_DURATION_MS = 180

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
 * After returning from background in a `display: fullscreen` PWA, covers the
 * viewport with a theme-matched veil while `<meta name="viewport">` briefly
 * toggles across animation frames, then fades the veil out once layout settles.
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
    let postRestoreRafId: number | null = null
    let veilCleanupTimerId: number | null = null
    let veilEl: HTMLDivElement | null = null
    let isReparsing = false

    const removeVeil = () => {
      if (veilCleanupTimerId !== null) {
        window.clearTimeout(veilCleanupTimerId)
        veilCleanupTimerId = null
      }
      if (veilEl) {
        veilEl.remove()
        veilEl = null
      }
    }

    const showVeil = () => {
      removeVeil()
      const mountTarget = document.body ?? document.documentElement
      const el = document.createElement('div')
      el.dataset.resumeVeil = '1'
      el.setAttribute('aria-hidden', 'true')
      el.style.position = 'fixed'
      el.style.inset = '0'
      el.style.zIndex = '2147483647'
      el.style.backgroundColor = 'var(--background, #121110)'
      el.style.opacity = '1'
      el.style.pointerEvents = 'none'
      el.style.transition = `opacity ${VEIL_FADE_DURATION_MS}ms ease-out`
      mountTarget.appendChild(el)
      veilEl = el
    }

    const fadeOutVeil = () => {
      if (!veilEl) {
        return
      }
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (prefersReducedMotion) {
        removeVeil()
        return
      }

      const activeVeil = veilEl
      // Ensure opacity=1 is committed before transitioning to 0.
      void activeVeil.offsetWidth
      activeVeil.style.opacity = '0'

      const onTransitionEnd = (event: TransitionEvent) => {
        if (event.target === activeVeil && event.propertyName === 'opacity') {
          removeVeil()
        }
      }
      activeVeil.addEventListener('transitionend', onTransitionEnd, { once: true })

      veilCleanupTimerId = window.setTimeout(() => {
        veilCleanupTimerId = null
        activeVeil.removeEventListener('transitionend', onTransitionEnd)
        removeVeil()
      }, VEIL_FADE_DURATION_MS + 80)
    }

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
      if (postRestoreRafId !== null) {
        window.cancelAnimationFrame(postRestoreRafId)
        postRestoreRafId = null
      }
      restoreMeta()
      removeVeil()
    }

    const runReparse = () => {
      if (document.visibilityState !== 'visible') {
        removeVeil()
        return
      }
      if (isEditableElementFocused()) {
        fadeOutVeil()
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
          // Wait one frame after restore so the final safe-area layout settles behind the veil.
          postRestoreRafId = window.requestAnimationFrame(() => {
            postRestoreRafId = null
            fadeOutVeil()
          })
        })
      })
    }

    const scheduleReparse = () => {
      clearPending()
      if (isEditableElementFocused()) {
        return
      }
      showVeil()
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

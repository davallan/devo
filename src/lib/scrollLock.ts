let lockCount = 0
let prevHtmlOverflow = ''
let prevBodyOverflow = ''

/** Returns true when one or more overlays currently hold a body scroll lock. */
export function isBodyScrollLocked(): boolean {
  return lockCount > 0
}

/**
 * Reference-counted scroll lock on `<html>` and `<body>`.
 * Safe when multiple overlays (e.g., AmbientAudioOverlay and AdaptiveForm) overlap.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => undefined

  if (lockCount === 0) {
    prevHtmlOverflow = document.documentElement.style.overflow
    prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1

  let released = false
  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0) {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
    }
  }
}

import { useEffect } from 'react'

/**
 * Prevents browser/window-level pinch-to-zoom while an interactive full-bleed canvas
 * (Bible Map or Bible Graph) is mounted, without disabling zoom on the rest of the app.
 *
 * Covers:
 * - iOS Safari (`gesturestart` / `gesturechange` / `gestureend` + multi-touch `touchmove`)
 * - Android Chrome / PWA (`maximum-scale=1.0, user-scalable=no` restored on unmount + multi-touch)
 * - Desktop trackpad pinch (`wheel` with `ctrlKey`)
 *
 * Canvas-native pinch/wheel zoom (MapLibre GL & ForceGraph) continues working uninterrupted
 * because `preventDefault()` only cancels the browser's default page zoom, never JS handlers.
 */
export function usePreventViewportZoom(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return

    const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    const prevViewportContent = viewportMeta?.getAttribute('content') ?? null
    if (viewportMeta && prevViewportContent !== null) {
      const cleaned = prevViewportContent
        .replace(/,?\s*maximum-scale\s*=\s*[^,]*/gi, '')
        .replace(/,?\s*user-scalable\s*=\s*[^,]*/gi, '')
      viewportMeta.setAttribute('content', `${cleaned}, maximum-scale=1.0, user-scalable=no`)
    }

    const preventGesture = (e: Event) => {
      e.preventDefault()
    }

    const preventMultiTouchZoom = (e: TouchEvent) => {
      if (e.touches.length > 1 && e.cancelable) {
        e.preventDefault()
      }
    }

    const preventTrackpadPinch = (e: WheelEvent) => {
      if (e.ctrlKey && e.cancelable) {
        e.preventDefault()
      }
    }

    document.addEventListener('gesturestart', preventGesture, { passive: false })
    document.addEventListener('gesturechange', preventGesture, { passive: false })
    document.addEventListener('gestureend', preventGesture, { passive: false })
    document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false })
    window.addEventListener('wheel', preventTrackpadPinch, { passive: false })

    return () => {
      if (viewportMeta && prevViewportContent !== null) {
        viewportMeta.setAttribute('content', prevViewportContent)
      }
      document.removeEventListener('gesturestart', preventGesture)
      document.removeEventListener('gesturechange', preventGesture)
      document.removeEventListener('gestureend', preventGesture)
      document.removeEventListener('touchmove', preventMultiTouchZoom)
      window.removeEventListener('wheel', preventTrackpadPinch)
    }
  }, [enabled])
}

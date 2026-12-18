const TAP_DURATION_MS = 8
const SUCCESS_PATTERN = [20, 45, 30]

let hapticsEnabled = true

/** Enables or disables all haptic vibration feedback across the app. */
export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled
}

/** Returns whether haptic vibration feedback is currently enabled. */
export function isHapticsEnabled(): boolean {
  return hapticsEnabled
}

function triggerHaptic(pattern: number | number[] = TAP_DURATION_MS): void {
  if (!hapticsEnabled) return
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return
  }
  try {
    navigator.vibrate(pattern)
  } catch {
    // Ignore environments that block vibrate before user gesture
  }
}

/** Subtle click/tap vibration for standard UI inputs. */
export function hapticTap(): void {
  triggerHaptic(TAP_DURATION_MS)
}

/** Distinctive confirmation vibration for significant events (e.g. hold-to-delete completion). */
export function hapticSuccess(): void {
  triggerHaptic(SUCCESS_PATTERN)
}

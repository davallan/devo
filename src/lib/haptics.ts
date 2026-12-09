export function triggerHaptic(pattern: number | number[] = 8): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return
  }
  try {
    navigator.vibrate(pattern)
  } catch {
    // Ignore environments that block vibrate before user gesture
  }
}

export function hapticTap(): void {
  triggerHaptic(8)
}

export function hapticSuccess(): void {
  triggerHaptic([10, 35, 16])
}

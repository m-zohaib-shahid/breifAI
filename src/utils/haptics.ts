/**
 * Subtle progressive-enhancement haptic tap on supported mobile devices.
 * Safely no-ops on desktop browsers, iOS Safari, or when vibration is blocked.
 */
export function triggerHaptic(pattern: number | number[] = 8): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore restricted haptic contexts
  }
}

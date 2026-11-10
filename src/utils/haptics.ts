export function triggerHaptic(type: 'light' | 'medium' | 'selection' = 'light'): void {
  if (typeof window !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (type === 'selection') {
        navigator.vibrate(8);
      } else if (type === 'light') {
        navigator.vibrate(14);
      } else if (type === 'medium') {
        navigator.vibrate([16, 50, 16]);
      }
    } catch {
      // Ignore vibration errors if blocked by browser policy
    }
  }
}


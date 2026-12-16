/**
 * Unregisters active service workers, clears Cache Storage entries, and reloads
 * the page so the user receives the latest deployed app bundle.
 */
export async function refreshPwaAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((reg) => reg.unregister()))
    }
    if ('caches' in window) {
      const cacheNames = await window.caches.keys()
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)))
    }
  } catch (err) {
    console.error('Failed to reset PWA cache:', err)
  } finally {
    window.location.reload()
  }
}

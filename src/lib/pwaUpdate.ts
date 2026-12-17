const APP_REFRESHING_KEY = 'devo:app_refreshing'
export const APP_REFRESH_EVENT = 'devo:app-refreshing'
const PRE_RELOAD_TRANSITION_MS = 220

export function isAppRefreshingFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(APP_REFRESHING_KEY) === '1'
  } catch {
    return false
  }
}

export function clearAppRefreshingFlag(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(APP_REFRESHING_KEY)
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.appRefreshing
  }
}

function markAppRefreshing(): void {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(APP_REFRESHING_KEY, '1')
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(APP_REFRESH_EVENT))
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.appRefreshing = '1'
  }
}

/**
 * Transitions into a branded update splash, unregisters active service workers,
 * clears Cache Storage entries, and reloads so the user receives the latest bundle.
 */
export async function refreshPwaAndReload(): Promise<void> {
  markAppRefreshing()

  const waitForSplash = new Promise<void>((resolve) => {
    window.setTimeout(resolve, PRE_RELOAD_TRANSITION_MS)
  })

  const clearCaches = async () => {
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
    }
  }

  await Promise.all([clearCaches(), waitForSplash])
  window.location.reload()
}

const WELCOME_SEEN_STORAGE_KEY = 'devo:welcome_seen'
const HAS_VISITED_STORAGE_KEY = 'devo:has_visited'

/** Returns true if the browser has already visited Devo or signed into an account. */
export function hasSeenWelcome(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return (
      window.localStorage.getItem(WELCOME_SEEN_STORAGE_KEY) === 'true' ||
      window.localStorage.getItem(HAS_VISITED_STORAGE_KEY) === 'true'
    )
  } catch {
    return false
  }
}

/** Marks the welcome landing page as seen so subsequent visits to `/` open `/read` directly. */
export function markWelcomeSeen(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(WELCOME_SEEN_STORAGE_KEY, 'true')
  } catch {
    // Ignore storage quota errors
  }
}

const RECENT_SEARCHES_KEY = 'devo.bible.recentSearches.v1'
const MAX_RECENT_SEARCHES = 6

export interface RecentBibleSearch {
  query: string
  mode: 'keyword' | 'semantic'
}

/** Reads persisted recent Bible searches from localStorage, failing safely to an empty list. */
export function loadRecentBibleSearches(): RecentBibleSearch[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is RecentBibleSearch =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentBibleSearch).query === 'string' &&
          ((item as RecentBibleSearch).mode === 'keyword' ||
            (item as RecentBibleSearch).mode === 'semantic'),
      )
      .map((item) => ({ query: item.query.trim(), mode: item.mode }))
      .filter((item) => item.query.length >= 2)
      .slice(0, MAX_RECENT_SEARCHES)
  } catch {
    return []
  }
}

/** Prepends a query to recent Bible searches (deduplicating case-insensitively) and persists it. */
export function saveRecentBibleSearch(
  query: string,
  mode: 'keyword' | 'semantic',
): RecentBibleSearch[] {
  const trimmed = query.trim()
  const current = loadRecentBibleSearches()
  if (trimmed.length < 2) return current

  const lower = trimmed.toLowerCase()
  const next: RecentBibleSearch[] = [
    { query: trimmed, mode },
    ...current.filter((item) => item.query.toLowerCase() !== lower),
  ].slice(0, MAX_RECENT_SEARCHES)

  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota / private-mode errors
  }
  return next
}

/** Clears all persisted recent Bible searches. */
export function clearRecentBibleSearches(): RecentBibleSearch[] {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY)
  } catch {
    // Ignore storage errors
  }
  return []
}

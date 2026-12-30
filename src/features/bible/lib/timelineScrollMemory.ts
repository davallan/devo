export type SavedTimelineViewMode = 'visual' | 'list'
export type SavedTimelineDensityMode = 'landmarks' | 'all'

export interface TimelinePositionSnapshot {
  viewMode: SavedTimelineViewMode
  density: SavedTimelineDensityMode
  expandedEventIds: string[]
  scrollY: number
  updatedAt: number
}

const STORAGE_KEY = 'devo.timeline.positions.v1'
const MAX_ENTRIES = 20

const memoryCache = new Map<string, TimelinePositionSnapshot>()
let hydratedFromSession = false

function hydrateCache(): void {
  if (hydratedFromSession || typeof window === 'undefined') return
  hydratedFromSession = true
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, TimelinePositionSnapshot>
    if (!parsed || typeof parsed !== 'object') return
    for (const [key, value] of Object.entries(parsed)) {
      if (
        value &&
        typeof value === 'object' &&
        (value.viewMode === 'visual' || value.viewMode === 'list') &&
        (value.density === 'landmarks' || value.density === 'all') &&
        typeof value.scrollY === 'number' &&
        Number.isFinite(value.scrollY) &&
        Array.isArray(value.expandedEventIds)
      ) {
        memoryCache.set(key, value)
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function flushCache(): void {
  if (typeof window === 'undefined') return
  try {
    if (memoryCache.size > MAX_ENTRIES) {
      const sorted = Array.from(memoryCache.entries()).sort(
        (a, b) => b[1].updatedAt - a[1].updatedAt,
      )
      memoryCache.clear()
      for (const [k, v] of sorted.slice(0, MAX_ENTRIES)) {
        memoryCache.set(k, v)
      }
    }
    const obj: Record<string, TimelinePositionSnapshot> = {}
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj))
  } catch {
    // Ignore quota / private-mode write errors
  }
}

/** Reads a saved timeline viewport & UI snapshot for a specific router history entry key. */
export function readTimelineSnapshot(historyKey: string): TimelinePositionSnapshot | null {
  if (!historyKey) return null
  hydrateCache()
  return memoryCache.get(historyKey) ?? null
}

/** Persists the user's current timeline position and UI state for back-navigation restoration. */
export function writeTimelineSnapshot(
  historyKey: string,
  snapshot: Omit<TimelinePositionSnapshot, 'updatedAt'>,
): void {
  if (!historyKey) return
  hydrateCache()
  memoryCache.set(historyKey, {
    ...snapshot,
    scrollY: Math.max(0, Math.round(snapshot.scrollY)),
    updatedAt: Date.now(),
  })
  flushCache()
}

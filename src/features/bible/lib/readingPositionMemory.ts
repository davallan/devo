export interface BiblePassageSnapshot {
  bookId: string
  chapter: number
  scrollY: number
  updatedAt: number
}

export interface DailyReadingSnapshot {
  dateKey: string
  passageId: string
  devotionalTime: 'am' | 'pm'
  scrollY: number
  updatedAt: number
}

const BIBLE_STORAGE_KEY = 'devo.biblePassage.positions.v1'
const DAILY_STORAGE_KEY = 'devo.dailyReading.positions.v1'
const MAX_ENTRIES = 30

const bibleCache = new Map<string, BiblePassageSnapshot>()
let bibleHydrated = false

const dailyCache = new Map<string, DailyReadingSnapshot>()
let dailyHydrated = false

function pruneAndSerialize<T extends { updatedAt: number }>(
  cache: Map<string, T>,
): Record<string, T> {
  if (cache.size > MAX_ENTRIES) {
    const sorted = Array.from(cache.entries()).sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    cache.clear()
    for (const [k, v] of sorted.slice(0, MAX_ENTRIES)) {
      cache.set(k, v)
    }
  }
  const obj: Record<string, T> = {}
  for (const [k, v] of cache.entries()) {
    obj[k] = v
  }
  return obj
}

function hydrateBibleCache(): void {
  if (bibleHydrated || typeof window === 'undefined') return
  bibleHydrated = true
  try {
    const raw = window.sessionStorage.getItem(BIBLE_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (
        typeof item.bookId === 'string' &&
        item.bookId.length > 0 &&
        typeof item.chapter === 'number' &&
        Number.isInteger(item.chapter) &&
        item.chapter >= 1 &&
        typeof item.scrollY === 'number' &&
        Number.isFinite(item.scrollY) &&
        typeof item.updatedAt === 'number'
      ) {
        bibleCache.set(key, {
          bookId: item.bookId,
          chapter: item.chapter,
          scrollY: Math.max(0, Math.round(item.scrollY)),
          updatedAt: item.updatedAt,
        })
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function flushBibleCache(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(BIBLE_STORAGE_KEY, JSON.stringify(pruneAndSerialize(bibleCache)))
  } catch {
    // Ignore quota / private-mode write errors
  }
}

function hydrateDailyCache(): void {
  if (dailyHydrated || typeof window === 'undefined') return
  dailyHydrated = true
  try {
    const raw = window.sessionStorage.getItem(DAILY_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (
        typeof item.dateKey === 'string' &&
        item.dateKey.length > 0 &&
        typeof item.passageId === 'string' &&
        item.passageId.length > 0 &&
        (item.devotionalTime === 'am' || item.devotionalTime === 'pm') &&
        typeof item.scrollY === 'number' &&
        Number.isFinite(item.scrollY) &&
        typeof item.updatedAt === 'number'
      ) {
        dailyCache.set(key, {
          dateKey: item.dateKey,
          passageId: item.passageId,
          devotionalTime: item.devotionalTime,
          scrollY: Math.max(0, Math.round(item.scrollY)),
          updatedAt: item.updatedAt,
        })
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function flushDailyCache(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(pruneAndSerialize(dailyCache)))
  } catch {
    // Ignore quota / private-mode write errors
  }
}

/** Reads a saved Bible Reader passage & scroll snapshot for a specific router history entry. */
export function readBiblePassageSnapshot(historyKey: string): BiblePassageSnapshot | null {
  if (!historyKey) return null
  hydrateBibleCache()
  return bibleCache.get(historyKey) ?? null
}

/** Persists the active Bible Reader passage and scroll offset for back-navigation restoration. */
export function writeBiblePassageSnapshot(
  historyKey: string,
  snapshot: Omit<BiblePassageSnapshot, 'updatedAt'>,
): void {
  if (!historyKey) return
  hydrateBibleCache()
  bibleCache.set(historyKey, {
    ...snapshot,
    scrollY: Math.max(0, Math.round(snapshot.scrollY)),
    updatedAt: Date.now(),
  })
  flushBibleCache()
}

/** Reads a saved Daily Reading passage & scroll snapshot for a specific router history entry. */
export function readDailyReadingSnapshot(historyKey: string): DailyReadingSnapshot | null {
  if (!historyKey) return null
  hydrateDailyCache()
  return dailyCache.get(historyKey) ?? null
}

/** Persists the active Daily Reading passage, date, devotional period, and scroll offset. */
export function writeDailyReadingSnapshot(
  historyKey: string,
  snapshot: Omit<DailyReadingSnapshot, 'updatedAt'>,
): void {
  if (!historyKey) return
  hydrateDailyCache()
  dailyCache.set(historyKey, {
    ...snapshot,
    scrollY: Math.max(0, Math.round(snapshot.scrollY)),
    updatedAt: Date.now(),
  })
  flushDailyCache()
}

import { serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { userPreferencesDoc } from '@/lib/firestore'

export interface EsvPassageResult {
  canonical: string
  passagesHtml: string[]
}

const LEGACY_CACHE_PREFIX = 'devo:esv:v1:'
const DAY_CACHE_KEY = 'devo:esv:day_cache:v1'
const USER_KEY_STORAGE = 'devo:esv_api_key'

interface DayPassageCache {
  dateKey: string
  passages: Record<string, EsvPassageResult>
}

function clearLegacyEsvCache(): void {
  if (typeof window === 'undefined') return
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(LEGACY_CACHE_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

function readDayCache(): DayPassageCache | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(DAY_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DayPassageCache>
    if (typeof parsed.dateKey !== 'string' || !parsed.passages || typeof parsed.passages !== 'object') {
      window.localStorage.removeItem(DAY_CACHE_KEY)
      return null
    }
    return {
      dateKey: parsed.dateKey,
      passages: parsed.passages,
    }
  } catch {
    window.localStorage.removeItem(DAY_CACHE_KEY)
    return null
  }
}

function writeDayCache(cache: DayPassageCache): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DAY_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Ensures the persistent ESV cache only retains passages for the active dateKey
 * so we stay within ESV.org caching limits when the day selection changes.
 */
export function ensureDayCache(dateKey: string): void {
  clearLegacyEsvCache()
  const existing = readDayCache()
  if (existing && existing.dateKey !== dateKey) {
    writeDayCache({ dateKey, passages: {} })
  }
}

function getDayCachedPassage(dateKey: string, reference: string): EsvPassageResult | null {
  const cache = readDayCache()
  if (!cache || cache.dateKey !== dateKey) return null
  return cache.passages[reference] ?? null
}

function setDayCachedPassage(dateKey: string, reference: string, result: EsvPassageResult): void {
  const existing = readDayCache()
  const next: DayPassageCache =
    existing && existing.dateKey === dateKey
      ? { dateKey, passages: { ...existing.passages, [reference]: result } }
      : { dateKey, passages: { [reference]: result } }
  writeDayCache(next)
}

export function getLocalEsvApiKey(): string {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(USER_KEY_STORAGE)?.trim() ?? ''
}

export function getStoredEsvApiKey(): string {
  const localKey = getLocalEsvApiKey()
  if (localKey) return localKey
  return (import.meta.env.VITE_ESV_API_KEY as string | undefined)?.trim() ?? ''
}

export function setStoredEsvApiKey(key: string): void {
  if (typeof window === 'undefined') return
  const trimmed = key.trim()
  if (trimmed) {
    window.localStorage.setItem(USER_KEY_STORAGE, trimmed)
  } else {
    window.localStorage.removeItem(USER_KEY_STORAGE)
  }
}

export async function persistEsvApiKey(key: string, userId?: string | null): Promise<void> {
  const trimmed = key.trim()
  setStoredEsvApiKey(trimmed)
  if (!db || !userId) return
  try {
    await setDoc(
      userPreferencesDoc(db, userId),
      {
        esvApiKey: trimmed,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  } catch (err) {
    console.error('Failed to persist ESV API key:', err)
  }
}

export async function fetchEsvPassage(
  reference: string,
  dateKey?: string,
  overrideKey?: string,
): Promise<EsvPassageResult> {
  const apiKey = overrideKey?.trim() || getStoredEsvApiKey()
  if (!apiKey) {
    throw new Error('ESV_API_KEY_MISSING')
  }

  if (dateKey) {
    const cached = getDayCachedPassage(dateKey, reference)
    if (cached) {
      return cached
    }
  }

  const params = new URLSearchParams({
    q: reference,
    'include-passage-references': 'false',
    'include-verse-numbers': 'true',
    'include-first-verse-numbers': 'true',
    'include-footnotes': 'false',
    'include-headings': 'true',
    'include-short-copyright': 'true',
    'include-audio-link': 'false',
  })

  const response = await fetch(`https://api.esv.org/v3/passage/html/?${params.toString()}`, {
    headers: {
      Authorization: `Token ${apiKey}`,
    },
  })

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('ESV_API_KEY_INVALID')
    }
    throw new Error(`ESV API error (${response.status})`)
  }

  const data = (await response.json()) as {
    canonical: string
    passages: string[]
  }

  const result: EsvPassageResult = {
    canonical: data.canonical || reference,
    passagesHtml: data.passages || [],
  }

  if (dateKey && result.passagesHtml.length > 0) {
    setDayCachedPassage(dateKey, reference, result)
  }

  return result
}

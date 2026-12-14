import { FreeUseBibleApi, type ApiTranslationBookChapter } from 'free-use-bible-api'
import type { ChapterRef } from '@/features/bible/data/readingPlan'

export const BSB_TRANSLATION_ID = 'BSB'

const bibleApi = new FreeUseBibleApi({ useCache: false })

export interface BsbChapterData {
  bookName: string
  bookId: string
  chapterNumber: number
  chapter: ApiTranslationBookChapter['chapter']
  audioLinks: Record<string, string>
  audioTimings: Record<string, string>
}

export interface BsbPassageResult {
  canonical: string
  chapters: BsbChapterData[]
}

export interface VerseAudioTiming {
  verse: number
  startTime: number
  endTime?: number
}

const READER_LABELS: Record<string, string> = {
  souer: 'Bob Souer',
  hays: 'Barry Hays',
  david: 'David Cochran Heath',
  gilbert: 'Jordan Gilbert',
}

export const DEFAULT_AUDIO_READER_ORDER = ['souer', 'hays', 'david', 'gilbert'] as const

/** Formats a BSB audio reader ID into a human-readable narrator name. */
export function getAudioReaderLabel(reader: string): string {
  const known = READER_LABELS[reader.toLowerCase()]
  if (known) return known
  if (!reader) return 'Narrator'
  return reader.charAt(0).toUpperCase() + reader.slice(1)
}

/** Picks the best available audio reader for a chapter given an optional user preference. */
export function resolveReaderForChapter(
  audioLinks: Record<string, string>,
  preferredReader?: string,
): string | null {
  const keys = Object.keys(audioLinks)
  if (keys.length === 0) return null
  if (preferredReader && audioLinks[preferredReader]) {
    return preferredReader
  }
  for (const candidate of DEFAULT_AUDIO_READER_ORDER) {
    if (audioLinks[candidate]) return candidate
  }
  return keys[0] ?? null
}

const LEGACY_ESV_PREFIX = 'devo:esv:v1:'
const LEGACY_ESV_DAY_CACHE_KEY = 'devo:esv:day_cache:v1'
const LEGACY_ESV_KEY_STORAGE = 'devo:esv_api_key'
const DAY_CACHE_KEY = 'devo:bsb:day_cache:v1'

interface DayPassageCache {
  dateKey: string
  passages: Record<string, BsbPassageResult>
}

function clearLegacyEsvStorage(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(LEGACY_ESV_DAY_CACHE_KEY)
    window.localStorage.removeItem(LEGACY_ESV_KEY_STORAGE)
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(LEGACY_ESV_PREFIX)) {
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
 * Ensures the persistent BSB day cache retains passages for the active dateKey
 * and cleans up any legacy ESV storage keys.
 */
export function ensureDayCache(dateKey: string): void {
  clearLegacyEsvStorage()
  const existing = readDayCache()
  if (existing && existing.dateKey !== dateKey) {
    writeDayCache({ dateKey, passages: {} })
  }
}

function getDayCachedPassage(dateKey: string, reference: string): BsbPassageResult | null {
  const cache = readDayCache()
  if (!cache || cache.dateKey !== dateKey) return null
  return cache.passages[reference] ?? null
}

function setDayCachedPassage(dateKey: string, reference: string, result: BsbPassageResult): void {
  const existing = readDayCache()
  const next: DayPassageCache =
    existing && existing.dateKey === dateKey
      ? { dateKey, passages: { ...existing.passages, [reference]: result } }
      : { dateKey, passages: { [reference]: result } }
  writeDayCache(next)
}

/** Fetches all chapters in a BSB reading passage via the Free Use Bible API. */
export async function fetchBsbPassage(
  reference: string,
  chapters: ChapterRef[],
  dateKey?: string,
): Promise<BsbPassageResult> {
  if (chapters.length === 0) {
    throw new Error(`No chapters specified for passage "${reference}"`)
  }

  if (dateKey) {
    const cached = getDayCachedPassage(dateKey, reference)
    if (cached && cached.chapters.length > 0) {
      return cached
    }
  }

  const responses = await Promise.all(
    chapters.map((ref) =>
      bibleApi.getTranslationBookChapter(BSB_TRANSLATION_ID, ref.bookId, ref.chapter),
    ),
  )

  const mapped: BsbChapterData[] = responses.map((res, idx) => {
    const ref = chapters[idx]
    if (!res?.chapter?.content) {
      throw new Error(`Missing chapter content for ${ref.book} ${ref.chapter}`)
    }
    return {
      bookName: ref.book,
      bookId: ref.bookId,
      chapterNumber: ref.chapter,
      chapter: res.chapter,
      audioLinks: res.thisChapterAudioLinks ?? {},
      audioTimings: res.thisChapterAudioTimings ?? {},
    }
  })

  const result: BsbPassageResult = {
    canonical: reference,
    chapters: mapped,
  }

  if (dateKey && result.chapters.length > 0) {
    setDayCachedPassage(dateKey, reference, result)
  }

  return result
}

/** Fetches verse-by-verse audio start timestamps for a chapter when available. */
export async function fetchBsbChapterAudioTimings(
  bookId: string,
  chapter: number,
  reader: string,
): Promise<VerseAudioTiming[]> {
  const response = await bibleApi.getTranslationBookChapterAudioTimings(
    BSB_TRANSLATION_ID,
    bookId,
    chapter,
    reader,
  )
  const verseTimes = Array.isArray(response?.verses) ? response.verses : []
  return verseTimes.map((startTime, idx) => ({
    verse: idx + 1,
    startTime,
    endTime: idx + 1 < verseTimes.length ? verseTimes[idx + 1] : undefined,
  }))
}

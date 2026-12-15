import { FreeUseBibleApi, type ApiTranslationBookChapter } from 'free-use-bible-api'
import type { ChapterRef } from '@/features/bible/data/readingPlan'

const BSB_TRANSLATION_ID = 'BSB'

const bibleApi = new FreeUseBibleApi({ useCache: false })

const ALLOWED_AUDIO_HOSTS = new Set(['audio.bible.helloao.org', 'bible.helloao.org'])

function isAllowedAudioUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && ALLOWED_AUDIO_HOSTS.has(parsed.hostname)
  } catch {
    return false
  }
}

function sanitizeAudioLinks(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {}
  const clean: Record<string, string> = {}
  for (const [reader, url] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof url === 'string' && isAllowedAudioUrl(url)) {
      clean[reader] = url
    }
  }
  return clean
}

export interface BsbChapterData {
  bookName: string
  bookId: string
  chapterNumber: number
  chapter: ApiTranslationBookChapter['chapter']
  audioLinks: Record<string, string>
  audioTimingReaders?: string[]
}

export interface BsbPassageResult {
  canonical: string
  chapters: BsbChapterData[]
}

const READER_LABELS: Record<string, string> = {
  souer: 'Bob Souer',
  hays: 'Barry Hays',
  david: 'David Cochran Heath',
  gilbert: 'Jordan Gilbert',
}

export const BSB_PREVIEW_READERS = ['souer', 'hays', 'david'] as const
export type BsbPreviewReader = (typeof BSB_PREVIEW_READERS)[number]

const DEFAULT_AUDIO_READER_ORDER = ['souer', 'hays', 'david', 'gilbert'] as const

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
const DAY_CACHE_KEY = 'devo:bsb:day_cache:v2'
const LEGACY_DAY_CACHE_KEY = 'devo:bsb:day_cache:v1'

interface DayPassageCache {
  dateKey: string
  passages: Record<string, BsbPassageResult>
}

let cleanedLegacyEsv = false
let activeCacheDateKey: string | null = null

function clearLegacyEsvStorage(): void {
  if (cleanedLegacyEsv || typeof window === 'undefined') return
  cleanedLegacyEsv = true
  try {
    window.localStorage.removeItem(LEGACY_ESV_DAY_CACHE_KEY)
    window.localStorage.removeItem(LEGACY_ESV_KEY_STORAGE)
    window.localStorage.removeItem(LEGACY_DAY_CACHE_KEY)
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
    try {
      window.localStorage.removeItem(DAY_CACHE_KEY)
    } catch {
      // Ignore storage access errors
    }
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
 * and cleans up any legacy ESV storage keys once per session.
 */
export function ensureDayCache(dateKey: string): void {
  clearLegacyEsvStorage()
  activeCacheDateKey = dateKey
  const existing = readDayCache()
  if (existing && existing.dateKey !== dateKey) {
    writeDayCache({ dateKey, passages: {} })
  }
}

function getDayCachedPassage(dateKey: string, reference: string): BsbPassageResult | null {
  const cache = readDayCache()
  if (!cache || cache.dateKey !== dateKey) return null
  const entry = cache.passages[reference]
  if (
    !entry ||
    typeof entry.canonical !== 'string' ||
    !Array.isArray(entry.chapters) ||
    entry.chapters.length === 0
  ) {
    return null
  }

  return {
    canonical: entry.canonical,
    chapters: entry.chapters.map((ch) => ({
      ...ch,
      audioLinks: sanitizeAudioLinks(ch.audioLinks),
      audioTimingReaders: Array.isArray(ch.audioTimingReaders)
        ? ch.audioTimingReaders.filter((r): r is string => typeof r === 'string')
        : [],
    })),
  }
}

function setDayCachedPassage(dateKey: string, reference: string, result: BsbPassageResult): void {
  // Ignore stale in-flight completions for a day that is no longer active
  if (activeCacheDateKey !== null && activeCacheDateKey !== dateKey) return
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
    if (cached) {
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
      audioLinks: sanitizeAudioLinks(res.thisChapterAudioLinks),
      audioTimingReaders:
        res.thisChapterAudioTimings && typeof res.thisChapterAudioTimings === 'object'
          ? Object.keys(res.thisChapterAudioTimings)
          : [],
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

export interface VerseTiming {
  verse: number
  start: number
}

interface BsbAlignWordsFile {
  verses?: Record<string, Array<{ start?: unknown }>>
}

const BSB_ALIGN_BASE_URL =
  'https://raw.githubusercontent.com/BSB-publishing/bsb-align/main/output'

async function fetchBsbAlignTimings(
  bookId: string,
  chapterNumber: number,
): Promise<VerseTiming[] | null> {
  const safeBookId = bookId.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!safeBookId || !Number.isInteger(chapterNumber) || chapterNumber < 1) return null

  const chapterPad = String(chapterNumber).padStart(3, '0')
  const url = `${BSB_ALIGN_BASE_URL}/${safeBookId}/${safeBookId}_${chapterPad}_words.json`

  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const data = (await response.json()) as BsbAlignWordsFile
    if (!data?.verses || typeof data.verses !== 'object') return null

    const timings: VerseTiming[] = []
    for (const [verseKey, words] of Object.entries(data.verses)) {
      const verse = Number.parseInt(verseKey, 10)
      if (!Number.isInteger(verse) || verse < 1 || !Array.isArray(words) || words.length === 0) {
        continue
      }
      const firstStart = words[0]?.start
      if (typeof firstStart === 'number' && Number.isFinite(firstStart) && firstStart >= 0) {
        timings.push({ verse, start: firstStart })
      }
    }

    if (timings.length === 0) return null
    timings.sort((a, b) => a.verse - b.verse)
    return timings
  } catch {
    return null
  }
}

/**
 * Fetches per-verse audio start times (in seconds) for a chapter and reader.
 * Uses the Free Use Bible API when available, and falls back to BSB-publishing/bsb-align
 * for the Hays narration. Returns `null` if unavailable (never approximates).
 */
export async function fetchChapterAudioTimings(
  bookId: string,
  chapterNumber: number,
  reader: string,
  hasApiTimings: boolean,
): Promise<VerseTiming[] | null> {
  if (hasApiTimings) {
    try {
      const res = await bibleApi.getTranslationBookChapterAudioTimings(
        BSB_TRANSLATION_ID,
        bookId,
        chapterNumber,
        reader,
      )
      if (
        Array.isArray(res?.verses) &&
        res.verses.length > 0 &&
        res.verses.every((sec) => typeof sec === 'number' && Number.isFinite(sec) && sec >= 0)
      ) {
        return res.verses.map((start, idx) => ({ verse: idx + 1, start }))
      }
    } catch {
      // Fall through to bsb-align fallback if eligible
    }
  }

  if (reader.toLowerCase() === 'hays') {
    return fetchBsbAlignTimings(bookId, chapterNumber)
  }

  return null
}

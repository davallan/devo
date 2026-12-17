import {
  type ApiDatasetChapterEvent,
  type ApiDatasetChapterPerson,
  type ApiDatasetChapterPlace,
  type ApiDatasetEntityChapterData,
  type ApiTranslationBookChapter,
  type DatasetChapterVerseReferences,
  FreeUseBibleApi,
} from 'free-use-bible-api'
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

function isVerseReferencesEntry(item: unknown): item is DatasetChapterVerseReferences {
  if (!item || typeof item !== 'object') return false
  const candidate = item as Partial<DatasetChapterVerseReferences>
  return typeof candidate.verse === 'number' && Array.isArray(candidate.references)
}

/** Fetches OpenBible cross-references for a chapter via the HelloAO `open-cross-ref` dataset. */
export async function fetchChapterCrossReferences(
  bookId: string,
  chapter: number,
): Promise<DatasetChapterVerseReferences[]> {
  let res
  try {
    res = await bibleApi.getDatasetBookChapter('open-cross-ref', bookId, chapter)
  } catch (err) {
    if (err instanceof Error && err.message.includes('Status: 404')) {
      return []
    }
    throw err
  }
  if (!res || !('content' in res.chapter) || !Array.isArray(res.chapter.content)) {
    return []
  }

  return res.chapter.content
    .filter(isVerseReferencesEntry)
    .filter((entry) => entry.references.length > 0)
    .map((entry) => ({
      verse: entry.verse,
      references: [...entry.references].sort((a, b) => b.score - a.score),
    }))
    .sort((a, b) => a.verse - b.verse)
}

export interface ChapterStudyEntities {
  places: ApiDatasetChapterPlace[]
  people: ApiDatasetChapterPerson[]
  events: ApiDatasetChapterEvent[]
  hasHistoryGlobePlaces: boolean
  hasTheographicData: boolean
}

function isEntityChapterData(chapter: unknown): chapter is ApiDatasetEntityChapterData {
  if (!chapter || typeof chapter !== 'object') return false
  const c = chapter as Partial<ApiDatasetEntityChapterData>
  return Array.isArray(c.places) && Array.isArray(c.people) && Array.isArray(c.events)
}

async function fetchOptionalEntityChapter(
  datasetId: 'history-globe' | 'theographic',
  bookId: string,
  chapter: number,
): Promise<ApiDatasetEntityChapterData | null> {
  try {
    const res = await bibleApi.getDatasetBookChapter(datasetId, bookId, chapter)
    if (res && isEntityChapterData(res.chapter)) {
      return res.chapter
    }
    return null
  } catch (err) {
    if (err instanceof Error && err.message.includes('Status: 404')) {
      return null
    }
    throw err
  }
}

/**
 * Fetches chapter places, people, and events strictly from the `bible.helloao.org` API
 * (`history-globe` for places, falling back/supplementing with `theographic` for people,
 * events, and places when available).
 */
export async function fetchChapterStudyEntities(
  bookId: string,
  chapter: number,
): Promise<ChapterStudyEntities> {
  const [hgResult, theoResult] = await Promise.allSettled([
    fetchOptionalEntityChapter('history-globe', bookId, chapter),
    fetchOptionalEntityChapter('theographic', bookId, chapter),
  ])

  const hg = hgResult.status === 'fulfilled' ? hgResult.value : null
  const theo = theoResult.status === 'fulfilled' ? theoResult.value : null

  if (hgResult.status === 'rejected' && theoResult.status === 'rejected') {
    throw hgResult.reason instanceof Error
      ? hgResult.reason
      : new Error('Could not load chapter study entities')
  }

  const hasHistoryGlobePlaces = Boolean(hg && hg.places.length > 0)
  const places = hasHistoryGlobePlaces ? hg!.places : (theo?.places ?? [])
  const people = hg && hg.people.length > 0 ? hg.people : (theo?.people ?? [])
  const events = hg && hg.events.length > 0 ? hg.events : (theo?.events ?? [])

  const usedTheographic =
    Boolean(theo) &&
    ((!hasHistoryGlobePlaces && (theo?.places.length ?? 0) > 0) ||
      (hg?.people.length ?? 0) === 0 && (theo?.people.length ?? 0) > 0 ||
      (hg?.events.length ?? 0) === 0 && (theo?.events.length ?? 0) > 0)

  return {
    places,
    people,
    events,
    hasHistoryGlobePlaces,
    hasTheographicData: usedTheographic,
  }
}

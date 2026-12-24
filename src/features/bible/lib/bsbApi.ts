import {
  type ApiTranslationBookChapter,
  FreeUseBibleApi,
} from 'free-use-bible-api'
import type { ChapterRef } from '@/features/bible/data/readingPlan'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getOfflineChapters,
  makeChapterKey,
  type OfflineChapterRecord,
  putOfflineChapters,
  sanitizeChapterAudioLinks,
} from '@/features/bible/lib/offlineBibleDb'

const BSB_TRANSLATION_ID = DEFAULT_OFFLINE_TRANSLATION

const bibleApi = new FreeUseBibleApi({ useCache: false })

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
const LEGACY_DAY_CACHE_V1_KEY = 'devo:bsb:day_cache:v1'
const LEGACY_DAY_CACHE_V2_KEY = 'devo:bsb:day_cache:v2'

let cleanedLegacyStorage = false

function clearLegacyPassageStorage(): void {
  if (cleanedLegacyStorage || typeof window === 'undefined') return
  cleanedLegacyStorage = true
  try {
    window.localStorage.removeItem(LEGACY_ESV_DAY_CACHE_KEY)
    window.localStorage.removeItem(LEGACY_ESV_KEY_STORAGE)
    window.localStorage.removeItem(LEGACY_DAY_CACHE_V1_KEY)
    window.localStorage.removeItem(LEGACY_DAY_CACHE_V2_KEY)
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

/**
 * Cleans up legacy localStorage passage caches once per session now that
 * chapters are persisted offline-first in IndexedDB.
 */
export function ensureDayCache(_dateKey: string): void {
  clearLegacyPassageStorage()
}

/**
 * Fetches all chapters in a BSB reading passage offline-first from IndexedDB,
 * falling back to the Free Use Bible API only for missing chapters and writing
 * them through to IndexedDB for future offline access.
 */
export async function fetchBsbPassage(
  reference: string,
  chapters: ChapterRef[],
  _dateKey?: string,
): Promise<BsbPassageResult> {
  if (chapters.length === 0) {
    throw new Error(`No chapters specified for passage "${reference}"`)
  }

  clearLegacyPassageStorage()

  const offlineMap = await getOfflineChapters(chapters, BSB_TRANSLATION_ID)
  const missingRefs = chapters.filter(
    (ref) => !offlineMap.has(makeChapterKey(ref.bookId, ref.chapter, BSB_TRANSLATION_ID)),
  )

  if (missingRefs.length > 0) {
    const responses = await Promise.all(
      missingRefs.map((ref) =>
        bibleApi.getTranslationBookChapter(BSB_TRANSLATION_ID, ref.bookId, ref.chapter),
      ),
    )

    const now = Date.now()
    const fetchedRecords: OfflineChapterRecord[] = []

    responses.forEach((res, idx) => {
      const ref = missingRefs[idx]
      if (!res?.chapter?.content) {
        throw new Error(`Missing chapter content for ${ref.book} ${ref.chapter}`)
      }
      const key = makeChapterKey(ref.bookId, ref.chapter, BSB_TRANSLATION_ID)
      const record: OfflineChapterRecord = {
        key,
        translationId: BSB_TRANSLATION_ID,
        bookId: ref.bookId,
        bookName: ref.book,
        chapterNumber: ref.chapter,
        chapter: res.chapter,
        audioLinks: sanitizeChapterAudioLinks(res.thisChapterAudioLinks),
        updatedAt: now,
      }
      offlineMap.set(key, record)
      fetchedRecords.push(record)
    })

    // Write-through asynchronously so offline reads accumulate without blocking UI
    void putOfflineChapters(fetchedRecords)
  }

  const mapped: BsbChapterData[] = chapters.map((ref) => {
    const key = makeChapterKey(ref.bookId, ref.chapter, BSB_TRANSLATION_ID)
    const record = offlineMap.get(key)
    if (!record) {
      throw new Error(`Missing chapter content for ${ref.book} ${ref.chapter}`)
    }
    return {
      bookName: ref.book,
      bookId: ref.bookId,
      chapterNumber: ref.chapter,
      chapter: record.chapter,
      audioLinks: record.audioLinks,
    }
  })

  return {
    canonical: reference,
    chapters: mapped,
  }
}

function needsSpaceBetweenChunks(prev: string, next: string): boolean {
  if (!prev || !next) return false
  if (/\s$/.test(prev) || /^\s/.test(next)) return false
  if (/[“‘([\u2014]$/.test(prev)) return false
  if (/^[,.;:?!’”)\]\u2014]/.test(next)) return false
  return true
}

/**
 * Extracts clean plain text for a verse or contiguous verse range from a loaded BSB chapter.
 */
export function extractChapterVerseText(
  chapterData: BsbChapterData,
  fromVerse: number,
  toVerse: number = fromVerse,
): string {
  const parts: string[] = []
  for (const item of chapterData.chapter.content) {
    if (item.type !== 'verse') continue
    if (item.number < fromVerse || item.number > toVerse) continue

    let verseText = ''
    for (const rawSub of item.content) {
      let chunk = ''
      if (typeof rawSub === 'string') {
        chunk = rawSub
      } else if (typeof rawSub === 'object' && rawSub !== null && 'text' in rawSub) {
        if ('descriptive' in rawSub && (rawSub as { descriptive?: boolean }).descriptive) continue
        chunk = rawSub.text
      }
      if (!chunk) continue
      if (needsSpaceBetweenChunks(verseText, chunk)) {
        verseText += ' '
      }
      verseText += chunk
    }

    const cleaned = verseText.replace(/\s+/g, ' ').trim()
    if (cleaned) {
      parts.push(cleaned)
    }
  }
  return parts.join(' ')
}

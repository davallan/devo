import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from 'idb'
import type { ApiTranslationBookChapter } from 'free-use-bible-api'
import type { Testament } from '@/features/bible/data/bibleBooks'
import type { ChapterRef } from '@/features/bible/data/readingPlan'

export const OFFLINE_BIBLE_DB_NAME = 'devo-bible'
export const OFFLINE_BIBLE_DB_VERSION = 1
export const OFFLINE_BIBLE_SCHEMA_VERSION = 2
export const DEFAULT_OFFLINE_TRANSLATION = 'BSB'

export type OfflineBibleStatus = 'idle' | 'downloading' | 'indexing' | 'ready' | 'error'

export interface OfflineTranslationMeta {
  key: string
  translationId: string
  schemaVersion: number
  status: OfflineBibleStatus
  bookCount: number
  chapterCount: number
  verseCount: number
  downloadedAt: number | null
  strongsReady: boolean
  error?: string
}

export interface OfflineChapterRecord {
  key: string
  translationId: string
  bookId: string
  bookName: string
  chapterNumber: number
  chapter: ApiTranslationBookChapter['chapter']
  audioLinks: Record<string, string>
  updatedAt: number
}

export interface OfflineVerseWord {
  w: string
  s?: string[]
}

export interface OfflineVerseRecord {
  /** Canonical numeric ID: bookOrder * 1_000_000 + chapter * 1_000 + verse (e.g. John 3:16 -> 43003016). */
  id: number
  translationId: string
  bookId: string
  bookName: string
  bookOrder: number
  testament: Testament
  chapter: number
  verse: number
  ref: string
  text: string
  textLower: string
  tokens: string[]
  words?: OfflineVerseWord[]
}

export interface OfflineLexiconRecord {
  code: string
  lemma: string
  transliteration: string
  definition: string
}

export interface DevoBibleDB extends DBSchema {
  meta: {
    key: string
    value: OfflineTranslationMeta
  }
  chapters: {
    key: string
    value: OfflineChapterRecord
  }
  verses: {
    key: number
    value: OfflineVerseRecord
    indexes: {
      by_token: string
      by_book_chapter: [string, number]
    }
  }
  lexicon: {
    key: string
    value: OfflineLexiconRecord
  }
}

const ALLOWED_AUDIO_HOSTS = new Set(['audio.bible.helloao.org', 'bible.helloao.org'])

/** Sanitizes chapter audio links to trusted HTTPS Bible API hosts. */
export function sanitizeChapterAudioLinks(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {}
  const clean: Record<string, string> = {}
  for (const [reader, url] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof url !== 'string') continue
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' && ALLOWED_AUDIO_HOSTS.has(parsed.hostname)) {
        clean[reader] = url
      }
    } catch {
      // Skip malformed URLs
    }
  }
  return clean
}

export function makeChapterKey(
  bookId: string,
  chapterNumber: number,
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): string {
  return `${translationId}:${bookId.toUpperCase()}:${chapterNumber}`
}

export function makeVerseId(bookOrder: number, chapterNumber: number, verseNumber: number): number {
  return bookOrder * 1_000_000 + chapterNumber * 1_000 + verseNumber
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}

let dbPromise: Promise<IDBPDatabase<DevoBibleDB> | null> | null = null

/** Opens (or reuses) the `devo-bible` IndexedDB instance, failing open to `null` if unavailable. */
export function getOfflineBibleDb(): Promise<IDBPDatabase<DevoBibleDB> | null> {
  if (!isIndexedDbAvailable()) {
    return Promise.resolve(null)
  }

  if (!dbPromise) {
    dbPromise = openDB<DevoBibleDB>(OFFLINE_BIBLE_DB_NAME, OFFLINE_BIBLE_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('chapters')) {
          db.createObjectStore('chapters', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('verses')) {
          const versesStore = db.createObjectStore('verses', { keyPath: 'id' })
          versesStore.createIndex('by_token', 'tokens', { multiEntry: true })
          versesStore.createIndex('by_book_chapter', ['bookId', 'chapter'])
        }
        if (!db.objectStoreNames.contains('lexicon')) {
          db.createObjectStore('lexicon', { keyPath: 'code' })
        }
      },
      blocking(_currentVersion, _blockedVersion, event) {
        ;(event.target as IDBDatabase | null)?.close()
        dbPromise = null
      },
      terminated() {
        dbPromise = null
      },
    }).catch(() => {
      dbPromise = null
      return null
    })
  }

  return dbPromise
}

export function createIdleOfflineMeta(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): OfflineTranslationMeta {
  return {
    key: translationId,
    translationId,
    schemaVersion: OFFLINE_BIBLE_SCHEMA_VERSION,
    status: 'idle',
    bookCount: 0,
    chapterCount: 0,
    verseCount: 0,
    downloadedAt: null,
    strongsReady: false,
  }
}

export async function getOfflineMeta(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<OfflineTranslationMeta> {
  const db = await getOfflineBibleDb()
  if (!db) return createIdleOfflineMeta(translationId)
  try {
    const existing = await db.get('meta', translationId)
    return existing ?? createIdleOfflineMeta(translationId)
  } catch {
    return createIdleOfflineMeta(translationId)
  }
}

export async function putOfflineMeta(meta: OfflineTranslationMeta): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  await db.put('meta', meta)
}

/** Fetches multiple chapter records from IndexedDB in a single readonly transaction. */
export async function getOfflineChapters(
  refs: ChapterRef[],
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<Map<string, OfflineChapterRecord>> {
  const found = new Map<string, OfflineChapterRecord>()
  if (refs.length === 0) return found

  const db = await getOfflineBibleDb()
  if (!db) return found

  try {
    const tx = db.transaction('chapters', 'readonly')
    const results = await Promise.all(
      refs.map((ref) => tx.store.get(makeChapterKey(ref.bookId, ref.chapter, translationId))),
    )
    await tx.done

    for (const record of results) {
      if (record && Array.isArray(record.chapter?.content)) {
        found.set(record.key, {
          ...record,
          audioLinks: sanitizeChapterAudioLinks(record.audioLinks),
        })
      }
    }
  } catch {
    // Fail open to network fetches if IndexedDB read fails
  }

  return found
}

/** Writes chapter records into IndexedDB (used for write-through caching of individual fetches). */
export async function putOfflineChapters(records: OfflineChapterRecord[]): Promise<void> {
  if (records.length === 0) return
  const db = await getOfflineBibleDb()
  if (!db) return

  try {
    const tx = db.transaction('chapters', 'readwrite')
    for (const record of records) {
      void tx.store.put(record)
    }
    await tx.done
  } catch {
    // Ignore storage quota / private-mode write errors
  }
}

/** Counts how many chapters are currently cached in IndexedDB (including write-through cache). */
export async function getCachedChapterCount(): Promise<number> {
  const db = await getOfflineBibleDb()
  if (!db) return 0
  try {
    return await db.count('chapters')
  } catch {
    return 0
  }
}

/** Closes any open connection and completely deletes the `devo-bible` IndexedDB database. */
export async function deleteOfflineBibleDatabase(): Promise<void> {
  if (!isIndexedDbAvailable()) return

  if (dbPromise) {
    const existing = await dbPromise.catch(() => null)
    dbPromise = null
    existing?.close()
  }

  await deleteDB(OFFLINE_BIBLE_DB_NAME)
}

/** Clears all offline chapters, verses, lexicon entries, and resets translation metadata. */
export async function clearOfflineBibleData(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return

  const tx = db.transaction(['meta', 'chapters', 'verses', 'lexicon'], 'readwrite')
  await Promise.all([
    tx.objectStore('chapters').clear(),
    tx.objectStore('verses').clear(),
    tx.objectStore('lexicon').clear(),
    tx.objectStore('meta').put(createIdleOfflineMeta(translationId)),
  ])
  await tx.done
}

/** Returns current browser storage usage/quota estimate when supported. */
export async function estimateOfflineStorage(): Promise<{
  usageBytes: number
  quotaBytes: number
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null
  }
  try {
    const est = await navigator.storage.estimate()
    if (typeof est.usage === 'number' && typeof est.quota === 'number') {
      return { usageBytes: est.usage, quotaBytes: est.quota }
    }
    return null
  } catch {
    return null
  }
}

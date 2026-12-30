import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from 'idb'
import type {
  ApiDatasetCategorizedVerse,
  ApiDatasetEventSummary,
  ApiDatasetPeopleGroupSummary,
  ApiDatasetPersonSummary,
  ApiDatasetPlaceSummary,
  ApiDatasetVersesHoliday,
  ApiTranslationBookChapter,
} from 'free-use-bible-api'
import type { Testament } from '@/features/bible/data/bibleBooks'
import type { ChapterRef } from '@/features/bible/data/readingPlan'

export const OFFLINE_BIBLE_DB_NAME = 'devo-bible'
export const OFFLINE_BIBLE_DB_VERSION = 4
export const OFFLINE_BIBLE_SCHEMA_VERSION = 2
export const SEMANTIC_INDEX_VERSION = 3
export const TIMELINE_SEMANTIC_INDEX_KEY = 'timeline-v1'
export const TIMELINE_SEMANTIC_INDEX_VERSION = 1
export const VERSE_OF_THE_DAY_DATASET_KEY = 'verse-of-the-day'
export const VERSE_OF_THE_DAY_DATASET_VERSION = 1
export const BIBLE_GRAPH_DIRECTORY_KEY = 'theographic-directory'
export const BIBLE_GRAPH_DATASET_VERSION = 1
export const DEFAULT_OFFLINE_TRANSLATION = 'BSB'
export const TRANSFORMERS_CACHE_NAME = 'transformers-cache'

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

export interface SemanticIndexManifest {
  version: number
  translationId: string
  modelId: string
  dtype: 'q8' | 'fp16' | 'fp32'
  pooling: 'cls' | 'mean'
  queryPrefix: string
  dimensions: number
  chunkCount: number
  vectorsFile: string
  scalesFile?: string
  metaFile: string
  vectorsByteLength: number
  scalesByteLength?: number
  metaByteLength: number
  generatedAt: string
}

export interface OfflineSemanticIndexRecord {
  key: string
  translationId: string
  version: number
  modelId: string
  dtype: 'q8' | 'fp16' | 'fp32'
  pooling: 'cls' | 'mean'
  queryPrefix: string
  dimensions: number
  chunkCount: number
  vectors: ArrayBuffer
  scales?: ArrayBuffer
  meta: ArrayBuffer
  byteLength: number
  downloadedAt: number
}

export interface OfflineSemanticIndexSummary {
  key: string
  translationId: string
  version: number
  modelId: string
  dimensions: number
  chunkCount: number
  byteLength: number
  downloadedAt: number
}

export interface OfflineVerseOfTheDayDataset {
  key: string
  version: number
  verses: ApiDatasetCategorizedVerse[]
  holidays: ApiDatasetVersesHoliday[]
  verseCount: number
  byteLength: number
  downloadedAt: number
}

export interface OfflineBibleGraphDirectory {
  key: string
  version: number
  people: ApiDatasetPersonSummary[]
  places: ApiDatasetPlaceSummary[]
  events: ApiDatasetEventSummary[]
  groups: ApiDatasetPeopleGroupSummary[]
  byteLength: number
  downloadedAt: number
}

export interface OfflineBibleGraphCacheEntry {
  key: string
  payload: unknown
  updatedAt: number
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
  semantic: {
    key: string
    value: OfflineSemanticIndexRecord
  }
  votd: {
    key: string
    value: OfflineVerseOfTheDayDataset
  }
  theographic: {
    key: string
    value: OfflineBibleGraphDirectory
  }
  theographicCache: {
    key: string
    value: OfflineBibleGraphCacheEntry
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
        if (!db.objectStoreNames.contains('semantic')) {
          db.createObjectStore('semantic', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('votd')) {
          db.createObjectStore('votd', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('theographic')) {
          db.createObjectStore('theographic', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('theographicCache')) {
          db.createObjectStore('theographicCache', { keyPath: 'key' })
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
  await clearTransformersBrowserCache()
}

/** Clears all offline chapters, verses, lexicon entries, semantic vectors, and resets metadata. */
export async function clearOfflineBibleData(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return

  const tx = db.transaction(
    ['meta', 'chapters', 'verses', 'lexicon', 'semantic', 'votd', 'theographic', 'theographicCache'],
    'readwrite',
  )
  await Promise.all([
    tx.objectStore('chapters').clear(),
    tx.objectStore('verses').clear(),
    tx.objectStore('lexicon').clear(),
    tx.objectStore('semantic').clear(),
    tx.objectStore('votd').clear(),
    tx.objectStore('theographic').clear(),
    tx.objectStore('theographicCache').clear(),
    tx.objectStore('meta').put(createIdleOfflineMeta(translationId)),
  ])
  await tx.done
  await clearTransformersBrowserCache()
}

/** Removes cached Transformers.js ONNX model weights from the Cache API. */
export async function clearTransformersBrowserCache(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    await caches.delete(TRANSFORMERS_CACHE_NAME)
  } catch {
    // Ignore cache API errors in restricted contexts
  }
}

/** Reads lightweight metadata for the locally stored semantic vector index. */
export async function getSemanticIndexSummary(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<OfflineSemanticIndexSummary | null> {
  const db = await getOfflineBibleDb()
  if (!db) return null
  try {
    const record = await db.get('semantic', translationId)
    if (!record || record.chunkCount <= 0) return null
    return {
      key: record.key,
      translationId: record.translationId,
      version: record.version,
      modelId: record.modelId,
      dimensions: record.dimensions,
      chunkCount: record.chunkCount,
      byteLength: record.byteLength,
      downloadedAt: record.downloadedAt,
    }
  } catch {
    return null
  }
}

/** Reads the full binary semantic index record from IndexedDB. */
export async function getSemanticIndexRecord(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<OfflineSemanticIndexRecord | null> {
  const db = await getOfflineBibleDb()
  if (!db) return null
  try {
    return (await db.get('semantic', translationId)) ?? null
  } catch {
    return null
  }
}

/** Persists a downloaded semantic vector index payload in IndexedDB. */
export async function putSemanticIndexRecord(record: OfflineSemanticIndexRecord): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  await db.put('semantic', record)
}

/** Deletes the local semantic vector index and cached ONNX embedding model weights. */
export async function clearSemanticIndexData(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<void> {
  const db = await getOfflineBibleDb()
  if (db) {
    try {
      await Promise.all([
        db.delete('semantic', translationId),
        db.delete('semantic', TIMELINE_SEMANTIC_INDEX_KEY),
      ])
    } catch {
      // Ignore storage errors
    }
  }
  await clearTransformersBrowserCache()
}

/** Reads the locally stored Verse of the Day dataset from IndexedDB. */
export async function getVerseOfTheDayDataset(): Promise<OfflineVerseOfTheDayDataset | null> {
  const db = await getOfflineBibleDb()
  if (!db) return null
  try {
    const record = await db.get('votd', VERSE_OF_THE_DAY_DATASET_KEY)
    if (!record || !Array.isArray(record.verses) || record.verses.length === 0) {
      return null
    }
    return record
  } catch {
    return null
  }
}

/** Persists the downloaded Verse of the Day dataset in IndexedDB. */
export async function putVerseOfTheDayDataset(
  record: OfflineVerseOfTheDayDataset,
): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  await db.put('votd', record)
}

/** Deletes the locally stored Verse of the Day dataset from IndexedDB. */
export async function clearVerseOfTheDayDataset(): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  try {
    await db.delete('votd', VERSE_OF_THE_DAY_DATASET_KEY)
  } catch {
    // Ignore storage errors
  }
}

/** Reads the locally stored Bible Graph (Theographic) directory index from IndexedDB. */
export async function getBibleGraphDirectory(): Promise<OfflineBibleGraphDirectory | null> {
  const db = await getOfflineBibleDb()
  if (!db) return null
  try {
    const record = await db.get('theographic', BIBLE_GRAPH_DIRECTORY_KEY)
    if (!record || !Array.isArray(record.people)) return null
    return record
  } catch {
    return null
  }
}

/** Persists the downloaded Bible Graph directory index in IndexedDB. */
export async function putBibleGraphDirectory(
  record: OfflineBibleGraphDirectory,
): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  await db.put('theographic', record)
}

/** Reads a cached Bible Graph chapter or entity record from IndexedDB. */
export async function getBibleGraphCacheEntry<T>(key: string): Promise<T | null> {
  const db = await getOfflineBibleDb()
  if (!db) return null
  try {
    const record = await db.get('theographicCache', key)
    return record ? (record.payload as T) : null
  } catch {
    return null
  }
}

/** Writes a Bible Graph chapter or entity record into IndexedDB cache. */
export async function putBibleGraphCacheEntry(key: string, payload: unknown): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  try {
    await db.put('theographicCache', { key, payload, updatedAt: Date.now() })
  } catch {
    // Ignore quota / private-mode write errors
  }
}

/** Deletes all Bible Graph directory and cached entity/chapter entries from IndexedDB. */
export async function clearBibleGraphData(): Promise<void> {
  const db = await getOfflineBibleDb()
  if (!db) return
  try {
    const tx = db.transaction(['theographic', 'theographicCache'], 'readwrite')
    await Promise.all([
      tx.objectStore('theographic').clear(),
      tx.objectStore('theographicCache').clear(),
    ])
    await tx.done
  } catch {
    // Ignore storage errors
  }
}

/**
 * Reads all cached offline chapters for a translation in a single readonly IndexedDB
 * transaction so the semantic search worker can attach passage text and BSB headings
 * for hybrid vector + BM25 search with zero extra downloads.
 */
export async function getAllOfflineChapters(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
): Promise<OfflineChapterRecord[]> {
  const db = await getOfflineBibleDb()
  if (!db) return []
  try {
    const all = await db.getAll('chapters')
    return all.filter(
      (record) => record.translationId === translationId && Array.isArray(record.chapter?.content),
    )
  } catch {
    return []
  }
}

/**
 * Fetches plain verse records for multiple chapter keys (`bookId:chapter`) in a single
 * readonly IndexedDB transaction for hydrating semantic passage search hits.
 */
export async function getOfflineVersesForChapters(
  chapterKeys: ReadonlyArray<{ bookId: string; chapter: number }>,
): Promise<Map<string, OfflineVerseRecord[]>> {
  const map = new Map<string, OfflineVerseRecord[]>()
  if (chapterKeys.length === 0) return map

  const db = await getOfflineBibleDb()
  if (!db) return map

  const unique = new Map<string, { bookId: string; chapter: number }>()
  for (const item of chapterKeys) {
    const key = `${item.bookId}:${item.chapter}`
    if (!unique.has(key)) {
      unique.set(key, item)
    }
  }

  try {
    const tx = db.transaction('verses', 'readonly')
    const byChapter = tx.store.index('by_book_chapter')
    const entries = Array.from(unique.entries())
    const results = await Promise.all(
      entries.map(([, ref]) => byChapter.getAll(IDBKeyRange.only([ref.bookId, ref.chapter]))),
    )
    await tx.done

    entries.forEach(([key], idx) => {
      const verses = results[idx]
      if (verses && verses.length > 0) {
        verses.sort((a, b) => a.verse - b.verse)
        map.set(key, verses)
      }
    })
  } catch {
    // Return partial/empty map on read error
  }

  return map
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

import type { ApiTranslationComplete, ChapterVerse } from 'free-use-bible-api'
import { BIBLE_BOOKS } from '@/features/bible/data/bibleBooks'
import {
  extractPlainVerseText,
  normalizeForPhraseMatch,
  tokenizeForIndex,
} from '@/features/bible/lib/bibleSearchTokenizer'
import {
  createIdleOfflineMeta,
  DEFAULT_OFFLINE_TRANSLATION,
  getOfflineBibleDb,
  getOfflineMeta,
  makeChapterKey,
  makeVerseId,
  OFFLINE_BIBLE_SCHEMA_VERSION,
  type OfflineChapterRecord,
  type OfflineTranslationMeta,
  type OfflineVerseRecord,
  putOfflineMeta,
  sanitizeChapterAudioLinks,
} from '@/features/bible/lib/offlineBibleDb'

export type OfflineBibleWorkerRequest =
  | { type: 'download'; translationId?: string; rebuild?: boolean }
  | { type: 'cancel' }

export type OfflineBibleWorkerResponse =
  | {
      type: 'progress'
      phase: 'downloading' | 'indexing'
      loadedBytes?: number
      totalBytes?: number
      completedBooks: number
      totalBooks: number
    }
  | { type: 'done'; meta: OfflineTranslationMeta }
  | { type: 'cancelled' }
  | { type: 'error'; message: string }

interface WorkerScope {
  postMessage(message: OfflineBibleWorkerResponse): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<OfflineBibleWorkerRequest>) => void,
  ): void
}

const workerScope = globalThis as unknown as WorkerScope

const API_ORIGIN = 'https://bible.helloao.org'
const BOOKS_PER_TRANSACTION = 2

const BOOK_META_BY_ID = new Map(
  BIBLE_BOOKS.map((book, index) => [
    book.bookId.toUpperCase(),
    { book, order: index + 1 },
  ]),
)

let activeAbortController: AbortController | null = null

async function downloadCompleteTranslation(
  translationId: string,
  signal: AbortSignal,
): Promise<ApiTranslationComplete> {
  const url = `${API_ORIGIN}/api/${encodeURIComponent(translationId)}/complete.json`
  const response = await fetch(url, { signal, cache: 'reload' })
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`)
  }

  const contentLengthHeader = response.headers.get('content-length')
  const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : NaN
  const hasKnownLength = Number.isFinite(totalBytes) && totalBytes > 0

  if (!response.body) {
    return (await response.json()) as ApiTranslationComplete
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loadedBytes = 0
  let lastReportedBytes = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loadedBytes += value.byteLength
      if (loadedBytes - lastReportedBytes >= 131_072) {
        lastReportedBytes = loadedBytes
        workerScope.postMessage({
          type: 'progress',
          phase: 'downloading',
          loadedBytes,
          totalBytes: hasKnownLength ? totalBytes : undefined,
          completedBooks: 0,
          totalBooks: BIBLE_BOOKS.length,
        })
      }
    }
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'downloading',
    loadedBytes,
    totalBytes: hasKnownLength ? totalBytes : loadedBytes,
    completedBooks: 0,
    totalBooks: BIBLE_BOOKS.length,
  })

  const merged = new Uint8Array(loadedBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  const decoded = new TextDecoder('utf-8').decode(merged)
  return JSON.parse(decoded) as ApiTranslationComplete
}

async function runDownloadAndIndex(translationId: string, rebuild: boolean): Promise<void> {
  activeAbortController?.abort()
  const controller = new AbortController()
  activeAbortController = controller
  const { signal } = controller

  const db = await getOfflineBibleDb()
  if (!db) {
    throw new Error('Offline storage isn’t available in this browser.')
  }

  const previousMeta = rebuild ? await getOfflineMeta(translationId) : null
  let clearedExisting = false

  try {
    if (!rebuild) {
      await putOfflineMeta({
        ...createIdleOfflineMeta(translationId),
        status: 'downloading',
      })
    }

    workerScope.postMessage({
      type: 'progress',
      phase: 'downloading',
      loadedBytes: 0,
      completedBooks: 0,
      totalBooks: BIBLE_BOOKS.length,
    })

    const complete = await downloadCompleteTranslation(translationId, signal)
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }

    const canonicalBooks = complete.books
      .map((apiBook) => {
        const lookup = BOOK_META_BY_ID.get(apiBook.id.toUpperCase())
        if (!lookup) return null
        return { apiBook, book: lookup.book, order: lookup.order }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => a.order - b.order)

    const totalBooks = canonicalBooks.length
    if (totalBooks === 0) {
      throw new Error('Could not read the downloaded Bible text. Please try again.')
    }

    if (rebuild) {
      const clearTx = db.transaction(['chapters', 'verses', 'lexicon', 'meta'], 'readwrite')
      await Promise.all([
        clearTx.objectStore('chapters').clear(),
        clearTx.objectStore('verses').clear(),
        clearTx.objectStore('lexicon').clear(),
        clearTx.objectStore('meta').put({
          ...createIdleOfflineMeta(translationId),
          status: 'indexing',
        }),
      ])
      await clearTx.done
      clearedExisting = true
    } else {
      await putOfflineMeta({
        ...createIdleOfflineMeta(translationId),
        status: 'indexing',
      })
    }

    const now = Date.now()
    let completedBooks = 0
    let totalChapters = 0
    let totalVerses = 0

    for (let start = 0; start < totalBooks; start += BOOKS_PER_TRANSACTION) {
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError')
      }

      const batch = canonicalBooks.slice(start, start + BOOKS_PER_TRANSACTION)
      const chapterRecords: OfflineChapterRecord[] = []
      const verseRecords: OfflineVerseRecord[] = []

      for (const { apiBook, book, order } of batch) {
        for (const ch of apiBook.chapters) {
          const chapterNumber = ch.chapter.number
          chapterRecords.push({
            key: makeChapterKey(book.bookId, chapterNumber, translationId),
            translationId,
            bookId: book.bookId,
            bookName: book.name,
            chapterNumber,
            chapter: ch.chapter,
            audioLinks: sanitizeChapterAudioLinks(ch.thisChapterAudioLinks),
            updatedAt: now,
          })
          totalChapters += 1

          for (const item of ch.chapter.content) {
            if (item.type !== 'verse') continue
            const verseItem = item as ChapterVerse
            const plainText = extractPlainVerseText(verseItem)
            if (!plainText) continue

            verseRecords.push({
              id: makeVerseId(order, chapterNumber, verseItem.number),
              translationId,
              bookId: book.bookId,
              bookName: book.name,
              bookOrder: order,
              testament: book.testament,
              chapter: chapterNumber,
              verse: verseItem.number,
              ref: `${book.name} ${chapterNumber}:${verseItem.number}`,
              text: plainText,
              textLower: normalizeForPhraseMatch(plainText),
              tokens: tokenizeForIndex(plainText),
            })
            totalVerses += 1
          }
        }
      }

      const tx = db.transaction(['chapters', 'verses'], 'readwrite')
      const chapterStore = tx.objectStore('chapters')
      const verseStore = tx.objectStore('verses')
      for (const record of chapterRecords) {
        void chapterStore.put(record)
      }
      for (const record of verseRecords) {
        void verseStore.put(record)
      }
      await tx.done

      completedBooks += batch.length
      workerScope.postMessage({
        type: 'progress',
        phase: 'indexing',
        completedBooks,
        totalBooks,
      })
    }

    const readyMeta: OfflineTranslationMeta = {
      key: translationId,
      translationId,
      schemaVersion: OFFLINE_BIBLE_SCHEMA_VERSION,
      status: 'ready',
      bookCount: totalBooks,
      chapterCount: totalChapters,
      verseCount: totalVerses,
      downloadedAt: Date.now(),
      strongsReady: false,
    }
    await putOfflineMeta(readyMeta)
    workerScope.postMessage({ type: 'done', meta: readyMeta })
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError'
    if (isAbort) {
      if (rebuild && !clearedExisting && previousMeta) {
        await putOfflineMeta(previousMeta).catch(() => {})
      } else {
        await putOfflineMeta(createIdleOfflineMeta(translationId)).catch(() => {})
      }
      workerScope.postMessage({ type: 'cancelled' })
      return
    }
    const message =
      err instanceof Error ? err.message : 'Failed to download offline Bible data.'
    if (rebuild && !clearedExisting && previousMeta?.status === 'ready') {
      await putOfflineMeta(previousMeta).catch(() => {})
    } else {
      await putOfflineMeta({
        ...createIdleOfflineMeta(translationId),
        status: 'error',
        error: message,
      }).catch(() => {})
    }
    workerScope.postMessage({ type: 'error', message })
  }
}

workerScope.addEventListener('message', (event) => {
  const msg = event.data
  if (msg.type === 'cancel') {
    activeAbortController?.abort()
    activeAbortController = null
    return
  }

  if (msg.type === 'download') {
    const translationId = msg.translationId ?? DEFAULT_OFFLINE_TRANSLATION
    void runDownloadAndIndex(translationId, Boolean(msg.rebuild))
  }
})

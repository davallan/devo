import { BIBLE_BOOKS } from '@/features/bible/data/bibleBooks'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getOfflineBibleDb,
  getOfflineMeta,
  type OfflineLexiconRecord,
  type OfflineTranslationMeta,
  type OfflineVerseWord,
  putOfflineMeta,
  STRONGS_INDEX_VERSION,
  type StrongsIndexManifest,
} from '@/features/bible/lib/offlineBibleDb'

export type StrongsWorkerRequest =
  | { type: 'download'; translationId?: string }
  | { type: 'remove'; translationId?: string }
  | { type: 'cancel' }

export type StrongsWorkerResponse =
  | {
      type: 'progress'
      phase: 'downloading' | 'indexing' | 'clearing'
      progress: number | null
      loadedBytes?: number
      totalBytes?: number
      completedBooks?: number
      totalBooks?: number
    }
  | { type: 'done'; meta: OfflineTranslationMeta }
  | { type: 'cancelled' }
  | { type: 'error'; message: string }

interface WorkerScope {
  postMessage(message: StrongsWorkerResponse): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<StrongsWorkerRequest>) => void,
  ): void
}

const workerScope = globalThis as unknown as WorkerScope

const MANIFEST_URL = `/strongs/bsb-strongs-v${STRONGS_INDEX_VERSION}.manifest.json`
const STRONGS_TOKEN_RE = /^[hg]\d+$/
const LEXICON_BATCH_SIZE = 1500
const BOOKS_PER_BATCH = 3

let activeAbortController: AbortController | null = null

async function fetchTextWithProgress(
  url: string,
  signal: AbortSignal,
  baseLoaded: number,
  knownTotal: number,
): Promise<string> {
  const response = await fetch(url, { signal, cache: 'reload' })
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (${response.status})`)
  }
  if (!response.body) {
    return await response.text()
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  let lastReported = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loaded += value.byteLength
      if (loaded - lastReported >= 131_072) {
        lastReported = loaded
        const totalLoaded = baseLoaded + loaded
        const pct = knownTotal > 0 ? Math.min(99, Math.round((totalLoaded / knownTotal) * 100)) : null
        workerScope.postMessage({
          type: 'progress',
          phase: 'downloading',
          progress: pct,
          loadedBytes: totalLoaded,
          totalBytes: knownTotal > 0 ? knownTotal : undefined,
        })
      }
    }
  }

  const merged = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8').decode(merged)
}

async function runDownloadAndInstall(translationId: string): Promise<void> {
  activeAbortController?.abort()
  const controller = new AbortController()
  activeAbortController = controller
  const { signal } = controller

  const db = await getOfflineBibleDb()
  if (!db) {
    throw new Error('IndexedDB is unavailable in this browser.')
  }

  const currentMeta = await getOfflineMeta(translationId)
  if (currentMeta.status !== 'ready') {
    throw new Error('Download the Offline Bible first before installing Strong’s Concordance.')
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'downloading',
    progress: 0,
  })

  const manifestRes = await fetch(MANIFEST_URL, { signal, cache: 'reload' })
  if (!manifestRes.ok) {
    throw new Error(`Could not load Strong’s manifest (${manifestRes.status})`)
  }
  const manifest = (await manifestRes.json()) as StrongsIndexManifest
  const totalBytes = (manifest.lexiconByteLength || 0) + (manifest.versesByteLength || 0)

  const lexiconText = await fetchTextWithProgress(
    `/strongs/${manifest.lexiconFile}`,
    signal,
    0,
    totalBytes,
  )
  const versesText = await fetchTextWithProgress(
    `/strongs/${manifest.versesFile}`,
    signal,
    manifest.lexiconByteLength || 0,
    totalBytes,
  )

  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'indexing',
    progress: 0,
    completedBooks: 0,
    totalBooks: BIBLE_BOOKS.length,
  })

  const lexiconRows = JSON.parse(lexiconText) as Array<[string, string, string, string]>
  const versesMap = JSON.parse(versesText) as Record<string, Array<[string] | [string, string]>>

  // Write Strong's lexicon entries
  {
    const clearTx = db.transaction('lexicon', 'readwrite')
    await clearTx.store.clear()
    await clearTx.done
  }

  for (let i = 0; i < lexiconRows.length; i += LEXICON_BATCH_SIZE) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    const tx = db.transaction('lexicon', 'readwrite')
    const slice = lexiconRows.slice(i, i + LEXICON_BATCH_SIZE)
    for (const [code, lemma, transliteration, definition] of slice) {
      const entry: OfflineLexiconRecord = {
        code,
        lemma,
        transliteration,
        definition,
      }
      void tx.store.put(entry)
    }
    await tx.done
  }

  // Enrich offline verses with normalized Strong's tokens and aligned gloss words
  const totalBooks = BIBLE_BOOKS.length
  for (let startIdx = 0; startIdx < totalBooks; startIdx += BOOKS_PER_BATCH) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    const endIdx = Math.min(totalBooks, startIdx + BOOKS_PER_BATCH)
    const minId = (startIdx + 1) * 1_000_000
    const maxId = (endIdx + 1) * 1_000_000

    const tx = db.transaction('verses', 'readwrite')
    const verses = await tx.store.getAll(IDBKeyRange.bound(minId, maxId, false, true))

    for (const verse of verses) {
      const mapping = versesMap[String(verse.id)]
      const baseTokens = verse.tokens.filter((token) => !STRONGS_TOKEN_RE.test(token))

      if (mapping && mapping.length > 0) {
        const tokenSet = new Set(baseTokens)
        const words: OfflineVerseWord[] = []

        for (const item of mapping) {
          const code = item[0]
          tokenSet.add(code.toLowerCase())
          const rawGloss = item[1]
          if (rawGloss) {
            for (const part of rawGloss.split('|')) {
              const trimmed = part.trim()
              if (trimmed) {
                words.push({ w: trimmed, s: [code] })
              }
            }
          }
        }

        verse.tokens = Array.from(tokenSet)
        verse.words = words
      } else {
        verse.tokens = baseTokens
        delete verse.words
      }

      void tx.store.put(verse)
    }
    await tx.done

    const completedBooks = endIdx
    const pct = Math.round((completedBooks / totalBooks) * 100)
    workerScope.postMessage({
      type: 'progress',
      phase: 'indexing',
      progress: pct,
      completedBooks,
      totalBooks,
    })
  }

  const latestMeta = await getOfflineMeta(translationId)
  const updatedMeta: OfflineTranslationMeta = {
    ...latestMeta,
    strongsReady: true,
    strongsVersion: manifest.version,
    strongsDownloadedAt: Date.now(),
    strongsLexiconCount: manifest.lexiconCount,
    strongsByteLength: totalBytes,
  }
  await putOfflineMeta(updatedMeta)

  workerScope.postMessage({
    type: 'done',
    meta: updatedMeta,
  })
}

async function runRemove(translationId: string): Promise<void> {
  activeAbortController?.abort()
  activeAbortController = null

  const db = await getOfflineBibleDb()
  if (!db) {
    throw new Error('IndexedDB is unavailable in this browser.')
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'clearing',
    progress: 0,
    completedBooks: 0,
    totalBooks: BIBLE_BOOKS.length,
  })

  {
    const tx = db.transaction('lexicon', 'readwrite')
    await tx.store.clear()
    await tx.done
  }

  const totalBooks = BIBLE_BOOKS.length
  for (let startIdx = 0; startIdx < totalBooks; startIdx += BOOKS_PER_BATCH) {
    const endIdx = Math.min(totalBooks, startIdx + BOOKS_PER_BATCH)
    const minId = (startIdx + 1) * 1_000_000
    const maxId = (endIdx + 1) * 1_000_000

    const tx = db.transaction('verses', 'readwrite')
    const verses = await tx.store.getAll(IDBKeyRange.bound(minId, maxId, false, true))

    for (const verse of verses) {
      const cleanedTokens = verse.tokens.filter((token) => !STRONGS_TOKEN_RE.test(token))
      if (cleanedTokens.length !== verse.tokens.length || verse.words !== undefined) {
        verse.tokens = cleanedTokens
        delete verse.words
        void tx.store.put(verse)
      }
    }
    await tx.done

    const completedBooks = endIdx
    workerScope.postMessage({
      type: 'progress',
      phase: 'clearing',
      progress: Math.round((completedBooks / totalBooks) * 100),
      completedBooks,
      totalBooks,
    })
  }

  const latestMeta = await getOfflineMeta(translationId)
  const updatedMeta: OfflineTranslationMeta = {
    ...latestMeta,
    strongsReady: false,
    strongsVersion: undefined,
    strongsDownloadedAt: null,
    strongsLexiconCount: undefined,
    strongsByteLength: undefined,
  }
  await putOfflineMeta(updatedMeta)

  workerScope.postMessage({
    type: 'done',
    meta: updatedMeta,
  })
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
    void runDownloadAndInstall(translationId).catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        workerScope.postMessage({ type: 'cancelled' })
        return
      }
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to install Strong’s Concordance.',
      })
    })
    return
  }

  if (msg.type === 'remove') {
    const translationId = msg.translationId ?? DEFAULT_OFFLINE_TRANSLATION
    void runRemove(translationId).catch((err) => {
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to remove Strong’s data.',
      })
    })
  }
})

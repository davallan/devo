import type { Testament } from '@/features/bible/data/bibleBooks'
import {
  clearSemanticIndexData,
  DEFAULT_OFFLINE_TRANSLATION,
  estimateOfflineStorage,
  getOfflineVersesForChapters,
  isIndexedDbAvailable,
  type OfflineSemanticIndexSummary,
} from '@/features/bible/lib/offlineBibleDb'
import type {
  SemanticComputeBackend,
  SemanticWorkerHit,
  SemanticWorkerRequest,
  SemanticWorkerResponse,
} from '@/features/bible/workers/semanticSearchWorker'
import { queryClient } from '@/lib/queryClient'

export const SEMANTIC_BIBLE_META_QUERY_KEY = [
  'semantic-bible-meta',
  DEFAULT_OFFLINE_TRANSLATION,
] as const

export type SemanticSyncOperation = 'idle' | 'downloading' | 'warming' | 'clearing'

export interface SemanticSyncState {
  operation: SemanticSyncOperation
  phase:
    | 'idle'
    | 'downloading-vectors'
    | 'loading-model'
    | 'indexing'
    | 'clearing'
  progress: number | null
  loadedBytes: number
  totalBytes: number | null
  engineReady: boolean
  backend: SemanticComputeBackend | null
  error: string | null
}

const INITIAL_STATE: SemanticSyncState = {
  operation: 'idle',
  phase: 'idle',
  progress: null,
  loadedBytes: 0,
  totalBytes: null,
  engineReady: false,
  backend: null,
  error: null,
}

export interface SemanticBibleSearchFilters {
  testament?: Testament
  bookId?: string
  limit?: number
}

export interface SemanticBibleMatch {
  id: string
  bookId: string
  bookName: string
  testament: Testament
  chapter: number
  startVerse: number
  endVerse: number
  ref: string
  heading?: string
  text: string
  score: number
}

export interface SemanticBibleSearchResponse {
  query: string
  elapsedMs: number
  backend: SemanticComputeBackend
  results: SemanticBibleMatch[]
}

let state: SemanticSyncState = INITIAL_STATE
let worker: Worker | null = null
let nextRequestId = 1
const listeners = new Set<() => void>()
const pendingSearches = new Map<
  number,
  {
    resolve: (result: {
      elapsedMs: number
      backend: SemanticComputeBackend
      hits: SemanticWorkerHit[]
    }) => void
    reject: (err: Error) => void
  }
>()

function setState(patch: Partial<SemanticSyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

function rejectAllPending(message: string): void {
  for (const [, pending] of pendingSearches) {
    pending.reject(new Error(message))
  }
  pendingSearches.clear()
}

function terminateWorker(): void {
  if (worker) {
    worker.terminate()
    worker = null
  }
  rejectAllPending('Semantic search worker reset.')
}

function ensureWorker(): Worker {
  if (worker) return worker
  const instance = new Worker(
    new URL('../workers/semanticSearchWorker.ts', import.meta.url),
    { type: 'module' },
  )

  instance.addEventListener('message', (event: MessageEvent<SemanticWorkerResponse>) => {
    const msg = event.data

    if (msg.type === 'progress') {
      setState({
        phase: msg.phase,
        progress: msg.progress,
        loadedBytes: msg.loadedBytes ?? state.loadedBytes,
        totalBytes: msg.totalBytes ?? state.totalBytes,
        error: null,
      })
      return
    }

    if (msg.type === 'ready') {
      setState({
        operation: 'idle',
        phase: 'idle',
        progress: 100,
        engineReady: true,
        backend: msg.backend,
        error: null,
      })
      queryClient.setQueryData<OfflineSemanticIndexSummary | null>(
        SEMANTIC_BIBLE_META_QUERY_KEY,
        msg.summary,
      )
      void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
      return
    }

    if (msg.type === 'search-result') {
      const pending = pendingSearches.get(msg.requestId)
      if (pending) {
        pendingSearches.delete(msg.requestId)
        pending.resolve({
          elapsedMs: msg.elapsedMs,
          backend: msg.backend,
          hits: msg.hits,
        })
      }
      return
    }

    if (msg.type === 'search-error') {
      const pending = pendingSearches.get(msg.requestId)
      if (pending) {
        pendingSearches.delete(msg.requestId)
        pending.reject(new Error(msg.message))
      }
      return
    }

    if (msg.type === 'cancelled') {
      terminateWorker()
      setState(INITIAL_STATE)
      void queryClient.invalidateQueries({ queryKey: SEMANTIC_BIBLE_META_QUERY_KEY })
      return
    }

    if (msg.type === 'error') {
      rejectAllPending(msg.message)
      setState({
        operation: 'idle',
        phase: 'idle',
        progress: null,
        engineReady: false,
        error: msg.message,
      })
    }
  })

  instance.addEventListener('error', (event) => {
    const message = event.message || 'Semantic search worker failed unexpectedly.'
    terminateWorker()
    setState({
      operation: 'idle',
      phase: 'idle',
      progress: null,
      engineReady: false,
      error: message,
    })
  })

  worker = instance
  return instance
}

export function getSemanticSyncState(): SemanticSyncState {
  return state
}

export function subscribeSemanticSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isSemanticSearchSupported(): boolean {
  return (
    isIndexedDbAvailable() &&
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined'
  )
}

/** Downloads the quantized BSB vector index + ONNX embedding model and builds the Orama index. */
export async function startSemanticIndexDownload(options?: { rebuild?: boolean }): Promise<void> {
  if (
    state.phase === 'downloading-vectors' ||
    state.phase === 'loading-model' ||
    state.phase === 'indexing' ||
    state.phase === 'clearing'
  ) {
    return
  }

  if (!isSemanticSearchSupported()) {
    setState({
      phase: 'idle',
      error: 'Semantic search requires IndexedDB, Web Workers, and WebAssembly.',
    })
    return
  }

  try {
    const estimate = await estimateOfflineStorage()
    if (estimate && estimate.quotaBytes - estimate.usageBytes < 50 * 1024 * 1024) {
      setState({
        phase: 'idle',
        error: 'Not enough free browser storage for semantic search (~50 MB needed).',
      })
      return
    }
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {})
    }
  } catch {
    // Continue even if storage estimate fails
  }

  setState({
    operation: 'downloading',
    phase: 'downloading-vectors',
    progress: 0,
    loadedBytes: 0,
    totalBytes: null,
    engineReady: false,
    error: null,
  })

  const instance = ensureWorker()
  const request: SemanticWorkerRequest = {
    type: 'download',
    translationId: DEFAULT_OFFLINE_TRANSLATION,
    rebuild: Boolean(options?.rebuild),
  }
  instance.postMessage(request)
}

/** Warms the semantic search worker from already-cached IndexedDB + Cache API data. */
export function warmSemanticSearchEngine(): void {
  if (!isSemanticSearchSupported() || state.engineReady || state.operation !== 'idle') return
  setState({
    operation: 'warming',
    phase: 'loading-model',
    progress: null,
    error: null,
  })
  const instance = ensureWorker()
  const request: SemanticWorkerRequest = {
    type: 'init',
    translationId: DEFAULT_OFFLINE_TRANSLATION,
  }
  instance.postMessage(request)
}

/** Cancels an active semantic download. */
export function cancelSemanticIndexDownload(): void {
  if (worker) {
    const request: SemanticWorkerRequest = { type: 'cancel' }
    worker.postMessage(request)
  } else {
    setState(INITIAL_STATE)
  }
}

/** Deletes the stored semantic vector pack and ONNX model cache without touching Bible text. */
export async function removeSemanticIndexData(): Promise<void> {
  if (state.operation === 'clearing') return
  terminateWorker()
  setState({
    ...INITIAL_STATE,
    operation: 'clearing',
    phase: 'clearing',
  })

  try {
    await clearSemanticIndexData(DEFAULT_OFFLINE_TRANSLATION)
    setState(INITIAL_STATE)
    queryClient.setQueryData<OfflineSemanticIndexSummary | null>(
      SEMANTIC_BIBLE_META_QUERY_KEY,
      null,
    )
    void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
  } catch {
    setState({
      ...INITIAL_STATE,
      error: 'Could not remove semantic search data.',
    })
  }
}

/** Executes a client-side semantic vector query and hydrates matched passages from IndexedDB. */
export async function searchSemanticBible(
  rawQuery: string,
  filters: SemanticBibleSearchFilters = {},
): Promise<SemanticBibleSearchResponse> {
  const query = rawQuery.trim()
  if (!query) {
    return {
      query: '',
      elapsedMs: 0,
      backend: state.backend ?? 'wasm',
      results: [],
    }
  }

  if (!state.engineReady && state.operation === 'idle') {
    setState({
      operation: 'warming',
      phase: 'loading-model',
      progress: null,
      error: null,
    })
  }

  const instance = ensureWorker()
  const requestId = nextRequestId++

  const workerResult = await new Promise<{
    elapsedMs: number
    backend: SemanticComputeBackend
    hits: SemanticWorkerHit[]
  }>((resolve, reject) => {
    pendingSearches.set(requestId, { resolve, reject })
    const request: SemanticWorkerRequest = {
      type: 'search',
      requestId,
      query,
      testament: filters.testament,
      bookId: filters.bookId,
      limit: filters.limit ?? 25,
    }
    instance.postMessage(request)
  })

  const chapterMap = await getOfflineVersesForChapters(
    workerResult.hits.map((hit) => ({ bookId: hit.bookId, chapter: hit.chapter })),
  )

  const results: SemanticBibleMatch[] = []
  for (const hit of workerResult.hits) {
    const chapterVerses = chapterMap.get(`${hit.bookId}:${hit.chapter}`) ?? []
    const slice = chapterVerses.filter(
      (v) => v.verse >= hit.startVerse && v.verse <= hit.endVerse,
    )
    const text = slice.map((v) => v.text).join(' ').trim()
    if (!text) continue

    const ref =
      hit.startVerse === hit.endVerse
        ? `${hit.bookName} ${hit.chapter}:${hit.startVerse}`
        : `${hit.bookName} ${hit.chapter}:${hit.startVerse}–${hit.endVerse}`

    results.push({
      id: `${hit.bookId}:${hit.chapter}:${hit.startVerse}-${hit.endVerse}`,
      bookId: hit.bookId,
      bookName: hit.bookName,
      testament: hit.testament,
      chapter: hit.chapter,
      startVerse: hit.startVerse,
      endVerse: hit.endVerse,
      ref,
      ...(hit.heading ? { heading: hit.heading } : {}),
      text,
      score: hit.score,
    })
  }

  return {
    query,
    elapsedMs: workerResult.elapsedMs,
    backend: workerResult.backend,
    results,
  }
}

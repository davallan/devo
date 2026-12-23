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

const RERANKER_PREF_KEY = 'devo.semantic.rerankerEnabled.v1'

function readRerankerPreference(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(RERANKER_PREF_KEY) === '1'
  } catch {
    return false
  }
}

function writeRerankerPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(RERANKER_PREF_KEY, '1')
    } else {
      window.localStorage.removeItem(RERANKER_PREF_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export type SemanticSyncOperation = 'idle' | 'downloading' | 'warming' | 'clearing'

export interface SemanticSyncState {
  operation: SemanticSyncOperation
  phase:
    | 'idle'
    | 'downloading-vectors'
    | 'loading-model'
    | 'loading-reranker'
    | 'indexing'
    | 'clearing'
  progress: number | null
  loadedBytes: number
  totalBytes: number | null
  engineReady: boolean
  backend: SemanticComputeBackend | null
  rerankerEnabled: boolean
  rerankerReady: boolean
  rerankerLoading: boolean
  rerankerError: string | null
  error: string | null
}

function createInitialState(rerankerEnabled = readRerankerPreference()): SemanticSyncState {
  return {
    operation: 'idle',
    phase: 'idle',
    progress: null,
    loadedBytes: 0,
    totalBytes: null,
    engineReady: false,
    backend: null,
    rerankerEnabled,
    rerankerReady: false,
    rerankerLoading: false,
    rerankerError: null,
    error: null,
  }
}

const INITIAL_STATE: SemanticSyncState = createInitialState()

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
  reranked: boolean
  isRefining: boolean
  results: SemanticBibleMatch[]
}

interface WorkerSearchPayload {
  elapsedMs: number
  backend: SemanticComputeBackend
  reranked: boolean
  isRefining: boolean
  hits: SemanticWorkerHit[]
}

let state: SemanticSyncState = INITIAL_STATE
let worker: Worker | null = null
let nextRequestId = 1
const listeners = new Set<() => void>()
const pendingSearches = new Map<
  number,
  {
    resolve: (result: WorkerSearchPayload) => void
    reject: (err: Error) => void
  }
>()
const pendingRefinements = new Map<number, (result: WorkerSearchPayload) => void>()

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
  pendingRefinements.clear()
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
        rerankerReady: msg.rerankerReady,
        error: null,
      })
      queryClient.setQueryData<OfflineSemanticIndexSummary | null>(
        SEMANTIC_BIBLE_META_QUERY_KEY,
        msg.summary,
      )
      void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
      return
    }

    if (msg.type === 'reranker-ready') {
      writeRerankerPreference(true)
      setState({
        phase: state.phase === 'loading-reranker' ? 'idle' : state.phase,
        progress: state.phase === 'loading-reranker' ? 100 : state.progress,
        backend: msg.backend,
        rerankerEnabled: true,
        rerankerReady: true,
        rerankerLoading: false,
        rerankerError: null,
      })
      void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
      return
    }

    if (msg.type === 'reranker-error') {
      setState({
        phase: state.phase === 'loading-reranker' ? 'idle' : state.phase,
        progress: state.phase === 'loading-reranker' ? null : state.progress,
        rerankerLoading: false,
        rerankerReady: false,
        rerankerError: msg.message,
      })
      return
    }

    if (msg.type === 'search-result') {
      const payload: WorkerSearchPayload = {
        elapsedMs: msg.elapsedMs,
        backend: msg.backend,
        reranked: msg.reranked,
        isRefining: msg.isRefining,
        hits: msg.hits,
      }
      const pending = pendingSearches.get(msg.requestId)
      if (pending) {
        pendingSearches.delete(msg.requestId)
        if (!msg.isRefining) {
          pendingRefinements.delete(msg.requestId)
        }
        pending.resolve(payload)
        return
      }
      const onRefine = pendingRefinements.get(msg.requestId)
      if (onRefine) {
        pendingRefinements.delete(msg.requestId)
        onRefine(payload)
      }
      return
    }

    if (msg.type === 'search-error') {
      pendingRefinements.delete(msg.requestId)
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
    enableReranker: state.rerankerEnabled,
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
    enableReranker: state.rerankerEnabled,
  }
  instance.postMessage(request)
}

/** Downloads/loads the optional ONNX cross-encoder reranker (~22 MB q8) and enables reranking. */
export async function enableSemanticReranker(): Promise<void> {
  if (!isSemanticSearchSupported() || state.rerankerLoading) return
  setState({
    phase: 'loading-reranker',
    progress: 0,
    loadedBytes: 0,
    totalBytes: null,
    rerankerLoading: true,
    rerankerError: null,
  })
  const instance = ensureWorker()
  const request: SemanticWorkerRequest = { type: 'enable-reranker' }
  instance.postMessage(request)
}

/** Disables cross-encoder reranking and releases its in-memory ONNX session. */
export function disableSemanticReranker(): void {
  writeRerankerPreference(false)
  if (worker) {
    const request: SemanticWorkerRequest = { type: 'disable-reranker' }
    worker.postMessage(request)
  }
  setState({
    rerankerEnabled: false,
    rerankerReady: false,
    rerankerLoading: false,
    rerankerError: null,
  })
  void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
}

/** Cancels an active semantic download. */
export function cancelSemanticIndexDownload(): void {
  if (worker) {
    const request: SemanticWorkerRequest = { type: 'cancel' }
    worker.postMessage(request)
  } else {
    setState(createInitialState())
  }
}

/** Deletes the stored semantic vector pack and ONNX model cache without touching Bible text. */
export async function removeSemanticIndexData(): Promise<void> {
  if (state.operation === 'clearing') return
  terminateWorker()
  writeRerankerPreference(false)
  setState({
    ...createInitialState(false),
    operation: 'clearing',
    phase: 'clearing',
  })

  try {
    await clearSemanticIndexData(DEFAULT_OFFLINE_TRANSLATION)
    setState(createInitialState(false))
    queryClient.setQueryData<OfflineSemanticIndexSummary | null>(
      SEMANTIC_BIBLE_META_QUERY_KEY,
      null,
    )
    void queryClient.invalidateQueries({ queryKey: ['bible-semantic-search'] })
  } catch {
    setState({
      ...createInitialState(false),
      error: 'Could not remove semantic search data.',
    })
  }
}

async function hydrateWorkerSearchPayload(
  query: string,
  payload: WorkerSearchPayload,
): Promise<SemanticBibleSearchResponse> {
  const chapterMap = await getOfflineVersesForChapters(
    payload.hits.map((hit) => ({ bookId: hit.bookId, chapter: hit.chapter })),
  )

  const results: SemanticBibleMatch[] = []
  for (const hit of payload.hits) {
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
    elapsedMs: payload.elapsedMs,
    backend: payload.backend,
    reranked: payload.reranked,
    isRefining: payload.isRefining,
    results,
  }
}

/**
 * Executes a client-side semantic vector query and hydrates matched passages from IndexedDB.
 * When cross-encoder reranking is enabled, resolves immediately with fast stage-1 results
 * (`isRefining: true`) and invokes `onRefined` once the cross-encoder finishes re-ordering.
 */
export async function searchSemanticBible(
  rawQuery: string,
  filters: SemanticBibleSearchFilters = {},
  options?: { onRefined?: (refined: SemanticBibleSearchResponse) => void },
): Promise<SemanticBibleSearchResponse> {
  const query = rawQuery.trim()
  if (!query) {
    return {
      query: '',
      elapsedMs: 0,
      backend: state.backend ?? 'wasm',
      reranked: false,
      isRefining: false,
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

  // Drop any stale refinement listeners from older superseded queries
  pendingRefinements.clear()
  if (options?.onRefined) {
    const callback = options.onRefined
    pendingRefinements.set(requestId, (refinedPayload) => {
      void hydrateWorkerSearchPayload(query, refinedPayload).then(callback)
    })
  }

  const workerResult = await new Promise<WorkerSearchPayload>((resolve, reject) => {
    pendingSearches.set(requestId, { resolve, reject })
    const request: SemanticWorkerRequest = {
      type: 'search',
      requestId,
      query,
      testament: filters.testament,
      bookId: filters.bookId,
      limit: filters.limit ?? 25,
      rerank: state.rerankerEnabled,
    }
    instance.postMessage(request)
  })

  return await hydrateWorkerSearchPayload(query, workerResult)
}

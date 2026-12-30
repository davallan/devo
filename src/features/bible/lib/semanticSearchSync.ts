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
  SemanticTimelineWorkerHit,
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

export interface SemanticTimelineSearchFilters {
  eraId?: string
  limit?: number
}

export interface SemanticTimelineSearchResponse {
  query: string
  elapsedMs: number
  backend: SemanticComputeBackend
  reranked: boolean
  hits: SemanticTimelineWorkerHit[]
}

export interface SemanticPaletteSearchOptions {
  includeTimeline: boolean
  bibleLimit?: number
  timelineLimit?: number
}

export interface SemanticPaletteSearchResponse {
  query: string
  elapsedMs: number
  backend: SemanticComputeBackend
  bibleResults: SemanticBibleMatch[]
  timelineHits: SemanticTimelineWorkerHit[]
}

interface WorkerSearchPayload {
  elapsedMs: number
  backend: SemanticComputeBackend
  reranked: boolean
  isRefining: boolean
  hits: SemanticWorkerHit[]
}

interface WorkerTimelineSearchPayload {
  elapsedMs: number
  backend: SemanticComputeBackend
  reranked: boolean
  hits: SemanticTimelineWorkerHit[]
}

interface WorkerPaletteSearchPayload {
  elapsedMs: number
  backend: SemanticComputeBackend
  bibleHits: SemanticWorkerHit[]
  timelineHits: SemanticTimelineWorkerHit[]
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
const pendingTimelineSearches = new Map<
  number,
  {
    resolve: (result: WorkerTimelineSearchPayload) => void
    reject: (err: Error) => void
  }
>()
const pendingPaletteSearches = new Map<
  number,
  {
    resolve: (result: WorkerPaletteSearchPayload) => void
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
  for (const [, pending] of pendingTimelineSearches) {
    pending.reject(new Error(message))
  }
  pendingTimelineSearches.clear()
  for (const [, pending] of pendingPaletteSearches) {
    pending.reject(new Error(message))
  }
  pendingPaletteSearches.clear()
}

function terminateWorker(): void {
  if (worker) {
    worker.terminate()
    worker = null
  }
  rejectAllPending('Meaning Search was reset.')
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
      void queryClient.invalidateQueries({ queryKey: ['bible-timeline-semantic-search'] })
      void queryClient.invalidateQueries({ queryKey: ['palette-semantic-search'] })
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
      void queryClient.invalidateQueries({ queryKey: ['bible-timeline-semantic-search'] })
      void queryClient.invalidateQueries({ queryKey: ['palette-semantic-search'] })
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
        pending.resolve(payload)
      }
      return
    }

    if (msg.type === 'timeline-search-result') {
      const payload: WorkerTimelineSearchPayload = {
        elapsedMs: msg.elapsedMs,
        backend: msg.backend,
        reranked: msg.reranked,
        hits: msg.hits,
      }
      const pending = pendingTimelineSearches.get(msg.requestId)
      if (pending) {
        pendingTimelineSearches.delete(msg.requestId)
        pending.resolve(payload)
      }
      return
    }

    if (msg.type === 'palette-search-result') {
      const payload: WorkerPaletteSearchPayload = {
        elapsedMs: msg.elapsedMs,
        backend: msg.backend,
        bibleHits: msg.bibleHits,
        timelineHits: msg.timelineHits,
      }
      const pending = pendingPaletteSearches.get(msg.requestId)
      if (pending) {
        pendingPaletteSearches.delete(msg.requestId)
        pending.resolve(payload)
      }
      return
    }

    if (msg.type === 'search-cancelled') {
      const pending = pendingSearches.get(msg.requestId)
      if (pending) {
        pendingSearches.delete(msg.requestId)
        pending.reject(new DOMException('Search superseded', 'AbortError'))
      }
      const pendingTimeline = pendingTimelineSearches.get(msg.requestId)
      if (pendingTimeline) {
        pendingTimelineSearches.delete(msg.requestId)
        pendingTimeline.reject(new DOMException('Search superseded', 'AbortError'))
      }
      const pendingPalette = pendingPaletteSearches.get(msg.requestId)
      if (pendingPalette) {
        pendingPaletteSearches.delete(msg.requestId)
        pendingPalette.reject(new DOMException('Search superseded', 'AbortError'))
      }
      return
    }

    if (msg.type === 'search-error') {
      const pending = pendingSearches.get(msg.requestId)
      if (pending) {
        pendingSearches.delete(msg.requestId)
        pending.reject(new Error(msg.message))
      }
      const pendingTimeline = pendingTimelineSearches.get(msg.requestId)
      if (pendingTimeline) {
        pendingTimelineSearches.delete(msg.requestId)
        pendingTimeline.reject(new Error(msg.message))
      }
      const pendingPalette = pendingPaletteSearches.get(msg.requestId)
      if (pendingPalette) {
        pendingPaletteSearches.delete(msg.requestId)
        pendingPalette.reject(new Error(msg.message))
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
    const message = event.message || 'Meaning Search ran into an issue. Please try again.'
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
      error: 'Meaning Search isn’t supported in this browser.',
    })
    return
  }

  try {
    const estimate = await estimateOfflineStorage()
    if (estimate && estimate.quotaBytes - estimate.usageBytes < 50 * 1024 * 1024) {
      setState({
        phase: 'idle',
        error: 'Not enough free space on this device to enable Meaning Search (about 50 MB needed).',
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
  void queryClient.invalidateQueries({ queryKey: ['bible-timeline-semantic-search'] })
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
    void queryClient.invalidateQueries({ queryKey: ['bible-timeline-semantic-search'] })
    void queryClient.invalidateQueries({ queryKey: ['palette-semantic-search'] })
  } catch {
    setState({
      ...createInitialState(false),
      error: 'Could not remove Meaning Search. Please try again.',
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
 * Executes a client-side semantic vector query (including optional cross-encoder reranking)
 * and hydrates the final matched passages from IndexedDB.
 */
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

/**
 * Executes a client-side semantic vector search over the enriched 450-event Bible Timeline index,
 * reusing the already-loaded ONNX embedding model and optional cross-encoder reranker.
 */
export async function searchSemanticTimeline(
  rawQuery: string,
  filters: SemanticTimelineSearchFilters = {},
): Promise<SemanticTimelineSearchResponse> {
  const query = rawQuery.trim()
  if (!query) {
    return {
      query: '',
      elapsedMs: 0,
      backend: state.backend ?? 'wasm',
      reranked: false,
      hits: [],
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

  const workerResult = await new Promise<WorkerTimelineSearchPayload>((resolve, reject) => {
    pendingTimelineSearches.set(requestId, { resolve, reject })
    const request: SemanticWorkerRequest = {
      type: 'search-timeline',
      requestId,
      query,
      eraId: filters.eraId,
      limit: filters.limit ?? 40,
      rerank: state.rerankerEnabled,
    }
    instance.postMessage(request)
  })

  return {
    query,
    elapsedMs: workerResult.elapsedMs,
    backend: workerResult.backend,
    reranked: workerResult.reranked,
    hits: workerResult.hits,
  }
}

/**
 * Fast, single-embedding semantic search for the Command Palette:
 * returns top Bible passages (hydrated from IndexedDB) and top Timeline events
 * in one worker pass without running the heavy cross-encoder reranker.
 */
export async function searchSemanticPalette(
  rawQuery: string,
  options: SemanticPaletteSearchOptions,
): Promise<SemanticPaletteSearchResponse> {
  const query = rawQuery.trim()
  if (!query) {
    return {
      query: '',
      elapsedMs: 0,
      backend: state.backend ?? 'wasm',
      bibleResults: [],
      timelineHits: [],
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

  const workerResult = await new Promise<WorkerPaletteSearchPayload>((resolve, reject) => {
    pendingPaletteSearches.set(requestId, { resolve, reject })
    const request: SemanticWorkerRequest = {
      type: 'search-palette',
      requestId,
      query,
      includeTimeline: options.includeTimeline,
      bibleLimit: options.bibleLimit ?? 3,
      timelineLimit: options.timelineLimit ?? 3,
    }
    instance.postMessage(request)
  })

  const hydrated = await hydrateWorkerSearchPayload(query, {
    elapsedMs: workerResult.elapsedMs,
    backend: workerResult.backend,
    reranked: false,
    isRefining: false,
    hits: workerResult.bibleHits,
  })

  return {
    query,
    elapsedMs: workerResult.elapsedMs,
    backend: workerResult.backend,
    bibleResults: hydrated.results,
    timelineHits: workerResult.timelineHits,
  }
}

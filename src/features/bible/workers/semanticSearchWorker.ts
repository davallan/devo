import { create, insertMultiple, search, type AnyOrama } from '@orama/orama'
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers'
import { BIBLE_BOOKS, type Testament } from '@/features/bible/data/bibleBooks'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getSemanticIndexRecord,
  type OfflineSemanticIndexRecord,
  type OfflineSemanticIndexSummary,
  putSemanticIndexRecord,
  SEMANTIC_INDEX_VERSION,
  type SemanticIndexManifest,
} from '@/features/bible/lib/offlineBibleDb'

export type SemanticComputeBackend = 'webgpu' | 'wasm'

export interface SemanticWorkerHit {
  bookOrder: number
  bookId: string
  bookName: string
  testament: Testament
  chapter: number
  startVerse: number
  endVerse: number
  score: number
}

export type SemanticWorkerRequest =
  | { type: 'download'; translationId?: string; rebuild?: boolean }
  | { type: 'init'; translationId?: string }
  | {
      type: 'search'
      requestId: number
      query: string
      testament?: Testament
      bookId?: string
      limit?: number
      minSimilarity?: number
    }
  | { type: 'cancel' }

export type SemanticWorkerResponse =
  | {
      type: 'progress'
      phase: 'downloading-vectors' | 'loading-model' | 'indexing'
      progress: number | null
      loadedBytes?: number
      totalBytes?: number
      detail?: string
    }
  | {
      type: 'ready'
      summary: OfflineSemanticIndexSummary
      backend: SemanticComputeBackend
    }
  | {
      type: 'search-result'
      requestId: number
      elapsedMs: number
      backend: SemanticComputeBackend
      hits: SemanticWorkerHit[]
    }
  | {
      type: 'search-error'
      requestId: number
      message: string
    }
  | { type: 'cancelled' }
  | { type: 'error'; message: string }

interface WorkerScope {
  postMessage(message: SemanticWorkerResponse): void
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<SemanticWorkerRequest>) => void,
  ): void
}

const workerScope = globalThis as unknown as WorkerScope

// Configure Transformers.js for browser-only Cache API execution
env.allowLocalModels = false
env.useBrowserCache = true

const MANIFEST_URL = `/semantic/bsb-v${SEMANTIC_INDEX_VERSION}.manifest.json`
const DEFAULT_MIN_SIMILARITY = 0.45
const DEFAULT_LIMIT = 25

let activeAbortController: AbortController | null = null
let oramaDb: AnyOrama | null = null
let extractor: FeatureExtractionPipeline | null = null
let activeRecordMeta: {
  translationId: string
  version: number
  modelId: string
  dtype: 'q8' | 'fp16' | 'fp32'
  pooling: 'cls' | 'mean'
  queryPrefix: string
  dimensions: number
  summary: OfflineSemanticIndexSummary
} | null = null
let activeBackend: SemanticComputeBackend = 'wasm'
let initPromise: Promise<void> | null = null

async function fetchBinaryWithProgress(
  url: string,
  signal: AbortSignal,
  baseLoaded: number,
  knownTotal: number,
): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal, cache: 'reload' })
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (${response.status})`)
  }
  if (!response.body) {
    return await response.arrayBuffer()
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
      if (loaded - lastReported >= 65_536) {
        lastReported = loaded
        const totalLoaded = baseLoaded + loaded
        const pct = knownTotal > 0 ? Math.min(99, Math.round((totalLoaded / knownTotal) * 100)) : null
        workerScope.postMessage({
          type: 'progress',
          phase: 'downloading-vectors',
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
  return merged.buffer
}

async function detectWebGpuAvailable(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } }
    if (!nav.gpu) return false
    const adapter = await nav.gpu.requestAdapter()
    return adapter !== null
  } catch {
    return false
  }
}

async function loadEmbeddingPipeline(
  modelId: string,
  dtype: 'q8' | 'fp16' | 'fp32',
): Promise<{ pipe: FeatureExtractionPipeline; backend: SemanticComputeBackend }> {
  const fileProgress = new Map<string, { loaded: number; total: number }>()

  const onProgress = (info: {
    status?: string
    file?: string
    loaded?: number
    total?: number
    progress?: number
  }) => {
    if (info.status === 'progress' && info.file && typeof info.total === 'number' && info.total > 0) {
      fileProgress.set(info.file, {
        loaded: typeof info.loaded === 'number' ? info.loaded : 0,
        total: info.total,
      })
      let loadedSum = 0
      let totalSum = 0
      for (const entry of fileProgress.values()) {
        loadedSum += entry.loaded
        totalSum += entry.total
      }
      const pct = totalSum > 0 ? Math.min(99, Math.round((loadedSum / totalSum) * 100)) : null
      workerScope.postMessage({
        type: 'progress',
        phase: 'loading-model',
        progress: pct,
        loadedBytes: loadedSum,
        totalBytes: totalSum,
      })
    } else if (info.status === 'initiate' || info.status === 'download') {
      workerScope.postMessage({
        type: 'progress',
        phase: 'loading-model',
        progress: fileProgress.size === 0 ? 0 : null,
      })
    }
  }

  const hasWebGpu = await detectWebGpuAvailable()
  if (hasWebGpu) {
    try {
      const pipe = await pipeline('feature-extraction', modelId, {
        dtype,
        device: 'webgpu',
        progress_callback: onProgress,
      })
      return { pipe, backend: 'webgpu' }
    } catch {
      // Gracefully fall back to WASM when WebGPU adapter/shader init fails
    }
  }

  const pipe = await pipeline('feature-extraction', modelId, {
    dtype,
    device: 'wasm',
    progress_callback: onProgress,
  })
  return { pipe, backend: 'wasm' }
}

function buildOramaIndex(record: OfflineSemanticIndexRecord): AnyOrama {
  const dimensions = record.dimensions
  const chunkCount = record.chunkCount
  const vectors = new Int8Array(record.vectors)
  const meta = new Uint16Array(record.meta)

  const db = create({
    schema: {
      id: 'string',
      bookId: 'enum',
      testament: 'enum',
      bookOrder: 'number',
      chapter: 'number',
      startVerse: 'number',
      endVerse: 'number',
      embedding: `vector[${dimensions}]`,
    },
  })

  const docs: Array<{
    id: string
    bookId: string
    testament: Testament
    bookOrder: number
    chapter: number
    startVerse: number
    endVerse: number
    embedding: number[]
  }> = []

  for (let idx = 0; idx < chunkCount; idx++) {
    const metaOffset = idx * 4
    const bookOrder = meta[metaOffset]
    const chapter = meta[metaOffset + 1]
    const startVerse = meta[metaOffset + 2]
    const endVerse = meta[metaOffset + 3]
    const book = BIBLE_BOOKS[bookOrder - 1]
    if (!book) continue

    const vecOffset = idx * dimensions
    const embedding = new Array<number>(dimensions)
    for (let d = 0; d < dimensions; d++) {
      embedding[d] = vectors[vecOffset + d] / 127
    }

    docs.push({
      id: `${book.bookId}:${chapter}:${startVerse}-${endVerse}`,
      bookId: book.bookId,
      testament: book.testament,
      bookOrder,
      chapter,
      startVerse,
      endVerse,
      embedding,
    })
  }

  insertMultiple(db, docs)
  return db
}

async function hydrateFromRecord(
  record: OfflineSemanticIndexRecord,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'loading-model',
    progress: 0,
  })

  if (!extractor || activeRecordMeta?.modelId !== record.modelId) {
    const loaded = await loadEmbeddingPipeline(record.modelId, record.dtype)
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    extractor = loaded.pipe
    activeBackend = loaded.backend
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'indexing',
    progress: 50,
  })

  oramaDb = buildOramaIndex(record)
  const summary: OfflineSemanticIndexSummary = {
    key: record.key,
    translationId: record.translationId,
    version: record.version,
    modelId: record.modelId,
    dimensions: record.dimensions,
    chunkCount: record.chunkCount,
    byteLength: record.byteLength,
    downloadedAt: record.downloadedAt,
  }
  activeRecordMeta = {
    translationId: record.translationId,
    version: record.version,
    modelId: record.modelId,
    dtype: record.dtype,
    pooling: record.pooling,
    queryPrefix: record.queryPrefix,
    dimensions: record.dimensions,
    summary,
  }

  workerScope.postMessage({
    type: 'ready',
    summary,
    backend: activeBackend,
  })
}

async function runDownloadAndInit(translationId: string): Promise<void> {
  activeAbortController?.abort()
  const controller = new AbortController()
  activeAbortController = controller
  const { signal } = controller

  workerScope.postMessage({
    type: 'progress',
    phase: 'downloading-vectors',
    progress: 0,
  })

  const manifestRes = await fetch(MANIFEST_URL, { signal, cache: 'reload' })
  if (!manifestRes.ok) {
    throw new Error(`Could not load semantic index manifest (${manifestRes.status})`)
  }
  const manifest = (await manifestRes.json()) as SemanticIndexManifest
  const totalBytes = (manifest.vectorsByteLength || 0) + (manifest.metaByteLength || 0)

  const vectorsUrl = `/semantic/${manifest.vectorsFile}`
  const metaUrl = `/semantic/${manifest.metaFile}`

  const vectors = await fetchBinaryWithProgress(vectorsUrl, signal, 0, totalBytes)
  const meta = await fetchBinaryWithProgress(metaUrl, signal, vectors.byteLength, totalBytes)

  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  const record: OfflineSemanticIndexRecord = {
    key: translationId,
    translationId,
    version: manifest.version,
    modelId: manifest.modelId,
    dtype: manifest.dtype,
    pooling: manifest.pooling,
    queryPrefix: manifest.queryPrefix,
    dimensions: manifest.dimensions,
    chunkCount: manifest.chunkCount,
    vectors,
    meta,
    byteLength: vectors.byteLength + meta.byteLength,
    downloadedAt: Date.now(),
  }

  await putSemanticIndexRecord(record)
  await hydrateFromRecord(record, signal)
}

async function ensureInitialized(translationId = DEFAULT_OFFLINE_TRANSLATION): Promise<void> {
  if (oramaDb && extractor && activeRecordMeta?.translationId === translationId) {
    return
  }
  if (!initPromise) {
    initPromise = (async () => {
      const record = await getSemanticIndexRecord(translationId)
      if (!record) {
        throw new Error('Semantic search index has not been downloaded yet.')
      }
      await hydrateFromRecord(record)
    })().finally(() => {
      initPromise = null
    })
  }
  await initPromise
}

async function runSearch(msg: Extract<SemanticWorkerRequest, { type: 'search' }>): Promise<void> {
  const started = performance.now()
  await ensureInitialized(DEFAULT_OFFLINE_TRANSLATION)
  if (!oramaDb || !extractor || !activeRecordMeta) {
    throw new Error('Semantic search engine failed to initialize.')
  }

  const input = `${activeRecordMeta.queryPrefix}${msg.query.trim()}`
  const output = await extractor(input, {
    pooling: activeRecordMeta.pooling,
    normalize: true,
  })
  const queryVector = Array.from(output.data as Float32Array)

  const where: Record<string, { eq: string }> = {}
  if (msg.bookId) {
    where.bookId = { eq: msg.bookId }
  } else if (msg.testament) {
    where.testament = { eq: msg.testament }
  }

  const results = search(oramaDb, {
    mode: 'vector',
    vector: {
      value: queryVector,
      property: 'embedding',
    },
    ...(Object.keys(where).length > 0 ? { where } : {}),
    similarity: msg.minSimilarity ?? DEFAULT_MIN_SIMILARITY,
    limit: msg.limit ?? DEFAULT_LIMIT,
  })

  const resolved = results instanceof Promise ? await results : results
  const hits: SemanticWorkerHit[] = []
  for (const hit of resolved.hits) {
    const doc = hit.document as unknown as {
      bookOrder: number
      bookId: string
      testament: Testament
      chapter: number
      startVerse: number
      endVerse: number
    }
    const book = BIBLE_BOOKS[doc.bookOrder - 1]
    if (!book) continue
    hits.push({
      bookOrder: doc.bookOrder,
      bookId: doc.bookId,
      bookName: book.name,
      testament: doc.testament,
      chapter: doc.chapter,
      startVerse: doc.startVerse,
      endVerse: doc.endVerse,
      score: hit.score,
    })
  }

  workerScope.postMessage({
    type: 'search-result',
    requestId: msg.requestId,
    elapsedMs: Math.round(performance.now() - started),
    backend: activeBackend,
    hits,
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
    void runDownloadAndInit(translationId).catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        workerScope.postMessage({ type: 'cancelled' })
        return
      }
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to set up semantic Bible search.',
      })
    })
    return
  }

  if (msg.type === 'init') {
    const translationId = msg.translationId ?? DEFAULT_OFFLINE_TRANSLATION
    void ensureInitialized(translationId).catch((err) => {
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not initialize semantic search.',
      })
    })
    return
  }

  if (msg.type === 'search') {
    void runSearch(msg).catch((err) => {
      workerScope.postMessage({
        type: 'search-error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Semantic search failed.',
      })
    })
  }
})

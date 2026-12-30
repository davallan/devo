import { create, insertMultiple, search, type AnyOrama } from '@orama/orama'
import {
  AutoModelForSequenceClassification,
  AutoTokenizer,
  env,
  pipeline,
  type FeatureExtractionPipeline,
  type PreTrainedModel,
  type PreTrainedTokenizer,
} from '@huggingface/transformers'
import { BIBLE_BOOKS, type Testament } from '@/features/bible/data/bibleBooks'
import {
  DEFAULT_OFFLINE_TRANSLATION,
  getAllOfflineChapters,
  getSemanticIndexRecord,
  type OfflineChapterRecord,
  type OfflineSemanticIndexRecord,
  type OfflineSemanticIndexSummary,
  putSemanticIndexRecord,
  SEMANTIC_INDEX_VERSION,
  TIMELINE_SEMANTIC_INDEX_KEY,
  TIMELINE_SEMANTIC_INDEX_VERSION,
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
  heading?: string
  score: number
}

export interface SemanticTimelineWorkerHit {
  eventId: string
  eraId: string
  score: number
}

export type SemanticWorkerRequest =
  | { type: 'download'; translationId?: string; rebuild?: boolean; enableReranker?: boolean }
  | { type: 'init'; translationId?: string; enableReranker?: boolean }
  | { type: 'enable-reranker' }
  | { type: 'disable-reranker' }
  | {
      type: 'search'
      requestId: number
      query: string
      testament?: Testament
      bookId?: string
      limit?: number
      minSimilarity?: number
      rerank?: boolean
    }
  | {
      type: 'search-timeline'
      requestId: number
      query: string
      eraId?: string
      limit?: number
      minSimilarity?: number
      rerank?: boolean
    }
  | {
      type: 'search-palette'
      requestId: number
      query: string
      includeTimeline: boolean
      bibleLimit?: number
      timelineLimit?: number
    }
  | { type: 'cancel' }

export type SemanticWorkerResponse =
  | {
      type: 'progress'
      phase: 'downloading-vectors' | 'loading-model' | 'loading-reranker' | 'indexing'
      progress: number | null
      loadedBytes?: number
      totalBytes?: number
      detail?: string
    }
  | {
      type: 'ready'
      summary: OfflineSemanticIndexSummary
      backend: SemanticComputeBackend
      rerankerReady: boolean
    }
  | {
      type: 'reranker-ready'
      backend: SemanticComputeBackend
    }
  | {
      type: 'reranker-error'
      message: string
    }
  | {
      type: 'search-result'
      requestId: number
      elapsedMs: number
      backend: SemanticComputeBackend
      reranked: boolean
      isRefining: boolean
      hits: SemanticWorkerHit[]
    }
  | {
      type: 'timeline-search-result'
      requestId: number
      elapsedMs: number
      backend: SemanticComputeBackend
      reranked: boolean
      hits: SemanticTimelineWorkerHit[]
    }
  | {
      type: 'palette-search-result'
      requestId: number
      elapsedMs: number
      backend: SemanticComputeBackend
      bibleHits: SemanticWorkerHit[]
      timelineHits: SemanticTimelineWorkerHit[]
    }
  | {
      type: 'search-error'
      requestId: number
      message: string
    }
  | {
      type: 'search-cancelled'
      requestId: number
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
const TIMELINE_MANIFEST_URL = `/semantic/timeline-v${TIMELINE_SEMANTIC_INDEX_VERSION}.manifest.json`
const DEFAULT_MIN_SIMILARITY = 0.42
const DEFAULT_TIMELINE_MIN_SIMILARITY = 0.54
const DEFAULT_TIMELINE_LIMIT = 40
const TIMELINE_RERANKER_TOP_K = 24
const DEFAULT_LIMIT = 25
const HYBRID_LEXICAL_WEIGHT = 0.08
const RERANKER_MODEL_ID = 'Xenova/ms-marco-MiniLM-L-6-v2'
const RERANKER_DTYPE = 'q8' as const
const RERANKER_TOP_K = 18
const RERANKER_MAX_LENGTH = 256
const RERANKER_TEMP = 2.0
const RERANKER_BLEND = 0.5
const STRUCTURAL_HEADING_RE = /^(?:Book\s+(?:One|Two|Three|Four|Five)|Psalms?\s+\d+(?:[–-]\d+)?)$/i
const NO_SPACE_AFTER_RE = /[“‘([\u2014]$/
const NO_SPACE_BEFORE_RE = /^[,.;:?!’”)\]\u2014]/

const STOP_WORDS = new Set([
  'a', 'about', 'against', 'all', 'an', 'and', 'are', 'as', 'at', 'be', 'been',
  'being', 'bible', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'feeling',
  'for', 'from', 'had', 'has', 'have', 'he', 'her', 'his', 'how', 'i', 'if',
  'in', 'into', 'is', 'it', 'its', 'me', 'my', 'no', 'not', 'of', 'on', 'or',
  'our', 'out', 'passage', 'passages', 'say', 'says', 'scripture', 'she',
  'should', 'so', 'some', 'someone', 'such', 'than', 'that', 'the', 'their',
  'them', 'then', 'there', 'these', 'they', 'this', 'those', 'to', 'too', 'up',
  'us', 'verse', 'verses', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
])

const GENERIC_BIBLE_TERMS = new Set([
  'god',
  'lord',
  'jesus',
  'christ',
  'people',
  'man',
  'men',
  'heart',
])

interface SemanticChunkDoc {
  id: string
  bookId: string
  testament: Testament
  bookOrder: number
  chapter: number
  startVerse: number
  endVerse: number
  heading: string
  text: string
}

const BOOK_ORDER_BY_ID = new Map(BIBLE_BOOKS.map((b, idx) => [b.bookId, idx + 1]))

let activeAbortController: AbortController | null = null
let lexicalDb: AnyOrama | null = null
let activeVectors: Int8Array | null = null
let activeScales: Float32Array | null = null
let activeMeta: Uint16Array | null = null
let activeChunkCount = 0
let activeDimensions = 384
let chunkDocs: SemanticChunkDoc[] = []
let docIndexById = new Map<string, number>()
let extractor: FeatureExtractionPipeline | null = null
let rerankTokenizer: PreTrainedTokenizer | null = null
let rerankModel: PreTrainedModel | null = null
let rerankLoadPromise: Promise<void> | null = null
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
let latestSearchRequestId = 0
let latestTimelineSearchRequestId = 0
let latestPaletteSearchRequestId = 0

interface TimelineEventMeta {
  id: string
  eraId: string
  summary: string
}

let timelineVectors: Int8Array | null = null
let timelineScales: Float32Array | null = null
let timelineMeta: TimelineEventMeta[] = []
let timelineDimensions = 384
let timelineLoadPromise: Promise<void> | null = null

function needsSpaceBetween(prev: string, next: string): boolean {
  if (!prev || !next) return false
  if (/\s$/.test(prev) || /^\s/.test(next)) return false
  if (NO_SPACE_AFTER_RE.test(prev)) return false
  if (NO_SPACE_BEFORE_RE.test(next)) return false
  return true
}

function extractPlainVerseText(content: ReadonlyArray<unknown>): string {
  let out = ''
  const appendText = (raw: string) => {
    if (!raw) return
    if (needsSpaceBetween(out, raw)) out += ' '
    out += raw
  }

  for (const item of content) {
    if (typeof item === 'string') {
      appendText(item)
    } else if (item && typeof item === 'object') {
      const obj = item as { text?: unknown; lineBreak?: unknown }
      if (typeof obj.text === 'string') {
        appendText(obj.text)
      } else if ('lineBreak' in obj) {
        if (out.length > 0 && !/\s$/.test(out)) out += ' '
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim()
}

function buildChapterTextLookup(
  chapters: ReadonlyArray<OfflineChapterRecord>,
): Map<string, { verses: Map<number, string>; headings: Map<number, string> }> {
  const lookup = new Map<string, { verses: Map<number, string>; headings: Map<number, string> }>()
  for (const record of chapters) {
    const bookId = record.bookId.toUpperCase()
    const chapterNum = record.chapterNumber
    const isAphorismChapter = bookId === 'PRO' && chapterNum >= 10 && chapterNum <= 29
    const verses = new Map<number, string>()
    const headings = new Map<number, string>()
    let activeHeading = ''

    for (const item of record.chapter?.content ?? []) {
      if (!item || typeof item !== 'object') continue
      if (item.type === 'heading') {
        const text = Array.isArray(item.content) ? item.content.join(' ').trim() : ''
        activeHeading = text && !STRUCTURAL_HEADING_RE.test(text) ? text : ''
      } else if (item.type === 'verse' && typeof item.number === 'number') {
        verses.set(item.number, extractPlainVerseText(item.content ?? []))
        if (activeHeading) {
          headings.set(item.number, activeHeading)
          if (isAphorismChapter) activeHeading = ''
        }
      }
    }
    lookup.set(`${bookId}:${chapterNum}`, { verses, headings })
  }
  return lookup
}

function extractLexicalTerms(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
}

function countMatchedTerms(haystack: string, terms: ReadonlyArray<string>): number {
  if (!haystack || terms.length === 0) return 0
  const words = haystack.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  if (words.length === 0) return 0
  let matched = 0
  for (const term of terms) {
    const prefix = term.length >= 4 ? term.slice(0, Math.min(term.length, 6)) : null
    const found = words.some((w) => w === term || (prefix !== null && w.startsWith(prefix)))
    if (found) matched++
  }
  return matched
}

function computeChunkCosine(docId: string, queryVector: Float32Array): number {
  if (!activeVectors) return 0
  const idx = docIndexById.get(docId)
  if (idx === undefined) return 0
  const scale = activeScales ? activeScales[idx] : 1 / 127
  const offset = idx * activeDimensions
  let dot = 0
  for (let d = 0; d < activeDimensions; d++) {
    dot += queryVector[d] * activeVectors[offset + d]
  }
  return Math.max(0, Math.min(1, dot * scale))
}

/**
 * Direct 4x-unrolled dot-product scan over compact Int8Array embeddings (~3 ms across 10.8k chunks,
 * 0 ms startup indexing, and ~4 MB RAM vs ~40 MB of JS float arrays).
 */
function scanVectors(
  queryVector: Float32Array,
  options: {
    bookId?: string
    testament?: Testament
    minSimilarity: number
    limit: number
  },
): Array<{ doc: SemanticChunkDoc; score: number }> {
  if (!activeVectors || !activeMeta || activeChunkCount === 0) return []

  const vectors = activeVectors
  const scales = activeScales
  const meta = activeMeta
  const dim = activeDimensions
  const targetBookOrder = options.bookId ? (BOOK_ORDER_BY_ID.get(options.bookId) ?? -1) : 0
  if (targetBookOrder === -1) return []
  const minBookOrder = options.testament === 'NT' ? 40 : 1
  const maxBookOrder = options.testament === 'OT' ? 39 : 66
  const minSim = options.minSimilarity
  const defaultScale = 1 / 127
  const dim4 = dim - (dim % 4)

  const candidates: Array<{ idx: number; score: number }> = []

  for (let idx = 0; idx < activeChunkCount; idx++) {
    const bookOrder = meta[idx * 4]
    if (targetBookOrder > 0) {
      if (bookOrder !== targetBookOrder) continue
    } else if (bookOrder < minBookOrder || bookOrder > maxBookOrder) {
      continue
    }

    const offset = idx * dim
    let dot = 0
    let d = 0
    for (; d < dim4; d += 4) {
      dot +=
        queryVector[d] * vectors[offset + d] +
        queryVector[d + 1] * vectors[offset + d + 1] +
        queryVector[d + 2] * vectors[offset + d + 2] +
        queryVector[d + 3] * vectors[offset + d + 3]
    }
    for (; d < dim; d++) {
      dot += queryVector[d] * vectors[offset + d]
    }

    const sim = dot * (scales ? scales[idx] : defaultScale)
    if (sim >= minSim) {
      candidates.push({ idx, score: sim > 1 ? 1 : sim })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  const top = candidates.slice(0, options.limit)
  const hits: Array<{ doc: SemanticChunkDoc; score: number }> = []
  for (const item of top) {
    const doc = chunkDocs[item.idx]
    if (doc) hits.push({ doc, score: item.score })
  }
  return hits
}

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

/**
 * Wraps binary vector buffers with zero allocation/indexing cost, and builds a lightweight
 * text-only Orama BM25 index (no vector field) for hybrid keyword + BSB heading boosts.
 */
async function buildSearchIndex(record: OfflineSemanticIndexRecord): Promise<void> {
  const dimensions = record.dimensions
  const chunkCount = record.chunkCount
  const vectors = new Int8Array(record.vectors)
  const scales = record.scales ? new Float32Array(record.scales) : null
  const meta = new Uint16Array(record.meta)

  const offlineChapters = await getAllOfflineChapters(record.translationId)
  const chapterLookup = buildChapterTextLookup(offlineChapters)
  const includeLexical = chapterLookup.size > 0

  const nextDocs: SemanticChunkDoc[] = new Array(chunkCount)
  const nextDocIndex = new Map<string, number>()
  const lexicalDocs: SemanticChunkDoc[] = []

  for (let idx = 0; idx < chunkCount; idx++) {
    const metaOffset = idx * 4
    const bookOrder = meta[metaOffset]
    const chapter = meta[metaOffset + 1]
    const startVerse = meta[metaOffset + 2]
    const endVerse = meta[metaOffset + 3]
    const book = BIBLE_BOOKS[bookOrder - 1]
    if (!book) continue

    let heading = ''
    let text = ''
    if (includeLexical) {
      const chData = chapterLookup.get(`${book.bookId}:${chapter}`)
      if (chData) {
        heading = chData.headings.get(startVerse) ?? ''
        const parts: string[] = []
        for (let v = startVerse; v <= endVerse; v++) {
          const verseText = chData.verses.get(v)
          if (verseText) parts.push(verseText)
        }
        text = parts.join(' ')
      }
    }

    const id = `${book.bookId}:${chapter}:${startVerse}-${endVerse}`
    const doc: SemanticChunkDoc = {
      id,
      bookId: book.bookId,
      testament: book.testament,
      bookOrder,
      chapter,
      startVerse,
      endVerse,
      heading,
      text,
    }
    nextDocs[idx] = doc
    nextDocIndex.set(id, idx)
    if (includeLexical) {
      lexicalDocs.push(doc)
    }
  }

  let nextLexicalDb: AnyOrama | null = null
  if (includeLexical && lexicalDocs.length > 0) {
    nextLexicalDb = create({
      schema: {
        id: 'string',
        bookId: 'enum',
        testament: 'enum',
        bookOrder: 'number',
        chapter: 'number',
        startVerse: 'number',
        endVerse: 'number',
        heading: 'string',
        text: 'string',
      },
    })
    insertMultiple(nextLexicalDb, lexicalDocs)
  }

  activeVectors = vectors
  activeScales = scales
  activeMeta = meta
  activeChunkCount = chunkCount
  activeDimensions = dimensions
  chunkDocs = nextDocs
  docIndexById = nextDocIndex
  lexicalDb = nextLexicalDb
}

async function ensureRerankerLoaded(reportProgress = false): Promise<void> {
  if (rerankTokenizer && rerankModel) return
  if (!rerankLoadPromise) {
    rerankLoadPromise = (async () => {
      const fileProgress = new Map<string, { loaded: number; total: number }>()
      const onProgress = reportProgress
        ? (info: {
            status?: string
            file?: string
            loaded?: number
            total?: number
          }) => {
            if (
              info.status === 'progress' &&
              info.file &&
              typeof info.total === 'number' &&
              info.total > 0
            ) {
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
                phase: 'loading-reranker',
                progress: pct,
                loadedBytes: loadedSum,
                totalBytes: totalSum,
              })
            } else if (info.status === 'initiate' || info.status === 'download') {
              workerScope.postMessage({
                type: 'progress',
                phase: 'loading-reranker',
                progress: fileProgress.size === 0 ? 0 : null,
              })
            }
          }
        : undefined

      const tokenizerPromise = AutoTokenizer.from_pretrained(RERANKER_MODEL_ID, {
        progress_callback: onProgress,
      })

      const hasWebGpu = await detectWebGpuAvailable()
      let model: PreTrainedModel | null = null
      if (hasWebGpu) {
        try {
          model = await AutoModelForSequenceClassification.from_pretrained(RERANKER_MODEL_ID, {
            dtype: RERANKER_DTYPE,
            device: 'webgpu',
            progress_callback: onProgress,
          })
        } catch {
          model = null
        }
      }
      if (!model) {
        model = await AutoModelForSequenceClassification.from_pretrained(RERANKER_MODEL_ID, {
          dtype: RERANKER_DTYPE,
          device: 'wasm',
          progress_callback: onProgress,
        })
      }

      const tokenizer = await tokenizerPromise
      rerankTokenizer = tokenizer
      rerankModel = model
    })().finally(() => {
      rerankLoadPromise = null
    })
  }
  await rerankLoadPromise
}

async function hydrateFromRecord(
  record: OfflineSemanticIndexRecord,
  signal?: AbortSignal,
  enableReranker = false,
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  workerScope.postMessage({
    type: 'progress',
    phase: 'loading-model',
    progress: 0,
  })

  // Load ONNX embedding model, lightweight BM25 index, and optional reranker concurrently
  const modelPromise =
    !extractor || activeRecordMeta?.modelId !== record.modelId
      ? loadEmbeddingPipeline(record.modelId, record.dtype)
      : Promise.resolve({ pipe: extractor, backend: activeBackend })

  const indexPromise = buildSearchIndex(record)
  const rerankerPromise = enableReranker
    ? ensureRerankerLoaded(false).catch(() => {
        // Non-fatal: search still works via bi-encoder + hybrid if reranker fails to warm
      })
    : Promise.resolve()

  const [loaded] = await Promise.all([modelPromise, indexPromise, rerankerPromise])
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  extractor = loaded.pipe
  activeBackend = loaded.backend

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
    rerankerReady: Boolean(rerankTokenizer && rerankModel),
  })
}

async function runDownloadAndInit(
  translationId: string,
  enableReranker = false,
): Promise<void> {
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
    throw new Error('Could not download Meaning Search data. Please check your connection and try again.')
  }
  const manifest = (await manifestRes.json()) as SemanticIndexManifest
  const totalBytes =
    (manifest.vectorsByteLength || 0) +
    (manifest.scalesByteLength || 0) +
    (manifest.metaByteLength || 0)

  const vectorsUrl = `/semantic/${manifest.vectorsFile}`
  const metaUrl = `/semantic/${manifest.metaFile}`

  const vectors = await fetchBinaryWithProgress(vectorsUrl, signal, 0, totalBytes)
  let loadedSoFar = vectors.byteLength
  let scales: ArrayBuffer | undefined
  if (manifest.scalesFile) {
    scales = await fetchBinaryWithProgress(
      `/semantic/${manifest.scalesFile}`,
      signal,
      loadedSoFar,
      totalBytes,
    )
    loadedSoFar += scales.byteLength
  }
  const meta = await fetchBinaryWithProgress(metaUrl, signal, loadedSoFar, totalBytes)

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
    scales,
    meta,
    byteLength: vectors.byteLength + (scales?.byteLength ?? 0) + meta.byteLength,
    downloadedAt: Date.now(),
  }

  await putSemanticIndexRecord(record)
  await hydrateFromRecord(record, signal, enableReranker)
}

async function ensureInitialized(
  translationId = DEFAULT_OFFLINE_TRANSLATION,
  enableReranker = false,
): Promise<void> {
  if (activeVectors && extractor && activeRecordMeta?.translationId === translationId) {
    if (enableReranker && (!rerankTokenizer || !rerankModel)) {
      await ensureRerankerLoaded(false).catch(() => {})
    }
    return
  }
  if (!initPromise) {
    initPromise = (async () => {
      const record = await getSemanticIndexRecord(translationId)
      if (!record) {
        throw new Error('Enable Meaning Search first to search by topic or meaning.')
      }
      await hydrateFromRecord(record, undefined, enableReranker)
    })().finally(() => {
      initPromise = null
    })
  }
  await initPromise
}

const MAX_QUERY_EMBEDDING_CACHE = 24
const queryEmbeddingCache = new Map<string, Float32Array>()

async function getOrEmbedQuery(
  trimmedQuery: string,
  meta: NonNullable<typeof activeRecordMeta>,
  pipe: FeatureExtractionPipeline,
): Promise<Float32Array> {
  const cacheKey = `${meta.modelId}|${trimmedQuery.toLowerCase()}`
  const cached = queryEmbeddingCache.get(cacheKey)
  if (cached) {
    // Refresh LRU order
    queryEmbeddingCache.delete(cacheKey)
    queryEmbeddingCache.set(cacheKey, cached)
    return cached
  }

  const input = `${meta.queryPrefix}${trimmedQuery}`
  const output = await pipe(input, {
    pooling: meta.pooling,
    normalize: true,
  })
  const vector = new Float32Array(output.data as Float32Array)
  queryEmbeddingCache.set(cacheKey, vector)
  if (queryEmbeddingCache.size > MAX_QUERY_EMBEDDING_CACHE) {
    const oldestKey = queryEmbeddingCache.keys().next().value
    if (oldestKey !== undefined) {
      queryEmbeddingCache.delete(oldestKey)
    }
  }
  return vector
}

async function runSearch(msg: Extract<SemanticWorkerRequest, { type: 'search' }>): Promise<void> {
  const started = performance.now()
  await ensureInitialized(DEFAULT_OFFLINE_TRANSLATION, Boolean(msg.rerank))
  if (!activeVectors || !extractor || !activeRecordMeta) {
    throw new Error('Could not start Meaning Search. Please try again.')
  }

  const trimmedQuery = msg.query.trim()
  const queryVector = await getOrEmbedQuery(trimmedQuery, activeRecordMeta, extractor)

  const where: Record<string, { eq: string }> = {}
  if (msg.bookId) {
    where.bookId = { eq: msg.bookId }
  } else if (msg.testament) {
    where.testament = { eq: msg.testament }
  }
  const hasWhere = Object.keys(where).length > 0

  const limit = msg.limit ?? DEFAULT_LIMIT
  const candidateLimit = Math.max(limit * 4, 100)

  const vecHits = scanVectors(queryVector, {
    bookId: msg.bookId,
    testament: msg.testament,
    minSimilarity: msg.minSimilarity ?? DEFAULT_MIN_SIMILARITY,
    limit: candidateLimit,
  })

  const fused = new Map<string, { doc: SemanticChunkDoc; vecScore: number; boost: number }>()
  for (const hit of vecHits) {
    fused.set(hit.doc.id, {
      doc: hit.doc,
      vecScore: hit.score,
      boost: 0,
    })
  }

  if (lexicalDb) {
    const lexicalTerms = extractLexicalTerms(trimmedQuery)
    const bm25Term = lexicalTerms.join(' ')
    if (bm25Term) {
      const specificTerms = lexicalTerms.filter((t) => !GENERIC_BIBLE_TERMS.has(t))
      const effectiveTerms = specificTerms.length > 0 ? specificTerms : lexicalTerms

      const recordBoost = (doc: SemanticChunkDoc, boost: number, minCosineForRescue: number) => {
        const existing = fused.get(doc.id)
        if (existing) {
          if (boost > existing.boost) existing.boost = boost
        } else {
          const cosine = computeChunkCosine(doc.id, queryVector)
          if (cosine >= minCosineForRescue) {
            fused.set(doc.id, {
              doc,
              vecScore: cosine,
              boost,
            })
          }
        }
      }

      const rawStrict = search(lexicalDb, {
        term: bm25Term,
        properties: ['heading', 'text'],
        boost: { heading: 2.0, text: 1.0 },
        ...(hasWhere ? { where } : {}),
        threshold: 0,
        limit: 40,
      })
      const strictLexResults = rawStrict instanceof Promise ? await rawStrict : rawStrict

      if (strictLexResults.hits.length > 0) {
        const maxScore = strictLexResults.hits[0].score
        const minNeeded =
          effectiveTerms.length <= 1
            ? 1
            : effectiveTerms.length <= 3
              ? effectiveTerms.length
              : Math.ceil(effectiveTerms.length * 0.75)

        for (const hit of strictLexResults.hits) {
          if (effectiveTerms.length === 1 && strictLexResults.count > 80) break
          const doc = hit.document as unknown as SemanticChunkDoc
          const matched = countMatchedTerms(`${doc.heading} ${doc.text}`, effectiveTerms)
          if (matched < minNeeded) continue
          const norm = maxScore > 0 ? hit.score / maxScore : 0
          if (norm < 0.4) continue
          recordBoost(doc, HYBRID_LEXICAL_WEIGHT * norm, 0.42)
        }
      }

      const rawHeadings = search(lexicalDb, {
        term: bm25Term,
        properties: ['heading'],
        ...(hasWhere ? { where } : {}),
        threshold: lexicalTerms.length >= 2 ? 0.5 : 0,
        limit: 20,
      })
      const headingResults = rawHeadings instanceof Promise ? await rawHeadings : rawHeadings

      if (headingResults.hits.length > 0) {
        const maxScore = headingResults.hits[0].score
        const neededHeadingTerms = effectiveTerms.length <= 1 ? 1 : 2
        for (const hit of headingResults.hits) {
          if (effectiveTerms.length === 1 && headingResults.count > 30) break
          const doc = hit.document as unknown as SemanticChunkDoc
          if (!doc.heading) continue
          const matched = countMatchedTerms(doc.heading, effectiveTerms)
          if (matched < neededHeadingTerms) continue
          const norm = maxScore > 0 ? hit.score / maxScore : 0
          recordBoost(doc, HYBRID_LEXICAL_WEIGHT * 1.45 * Math.max(0.65, norm), 0.38)
        }
      }
    }
  }

  const ranked = Array.from(fused.values()).sort(
    (a, b) => b.vecScore + b.boost - (a.vecScore + a.boost),
  )

  // Deduplicate overlapping chunks in the same chapter (from 1-verse section overlap)
  // BEFORE optional cross-encoder reranking so every candidate slot is a distinct passage.
  const poolLimit = msg.rerank ? Math.max(limit, RERANKER_TOP_K) : limit
  const keptRangesByChapter = new Map<string, Array<{ start: number; end: number }>>()
  const deduped: Array<{ doc: SemanticChunkDoc; baseScore: number }> = []
  for (const entry of ranked) {
    if (deduped.length >= poolLimit) break
    const doc = entry.doc
    const book = BIBLE_BOOKS[doc.bookOrder - 1]
    if (!book) continue

    const chapterKey = `${doc.bookId}:${doc.chapter}`
    const existingRanges = keptRangesByChapter.get(chapterKey)
    if (
      existingRanges &&
      existingRanges.some((r) => doc.startVerse <= r.end && doc.endVerse >= r.start)
    ) {
      continue
    }
    if (existingRanges) {
      existingRanges.push({ start: doc.startVerse, end: doc.endVerse })
    } else {
      keptRangesByChapter.set(chapterKey, [{ start: doc.startVerse, end: doc.endVerse }])
    }

    deduped.push({
      doc,
      baseScore: Math.min(1, entry.vecScore + entry.boost),
    })
  }

  const toWorkerHits = (
    items: ReadonlyArray<{ doc: SemanticChunkDoc; baseScore: number }>,
  ): SemanticWorkerHit[] => {
    const out: SemanticWorkerHit[] = []
    for (const item of items.slice(0, limit)) {
      const doc = item.doc
      const book = BIBLE_BOOKS[doc.bookOrder - 1]
      if (!book) continue
      out.push({
        bookOrder: doc.bookOrder,
        bookId: doc.bookId,
        bookName: book.name,
        testament: doc.testament,
        chapter: doc.chapter,
        startVerse: doc.startVerse,
        endVerse: doc.endVerse,
        ...(doc.heading ? { heading: doc.heading } : {}),
        score: Math.min(1, Math.max(0, item.baseScore)),
      })
    }
    return out
  }

  const canRerank =
    Boolean(msg.rerank) &&
    Boolean(rerankTokenizer && rerankModel) &&
    deduped.length > 1 &&
    deduped.slice(0, RERANKER_TOP_K).some((item) => item.doc.text.length > 0)

  if (!canRerank || !rerankTokenizer || !rerankModel) {
    workerScope.postMessage({
      type: 'search-result',
      requestId: msg.requestId,
      elapsedMs: Math.round(performance.now() - started),
      backend: activeBackend,
      reranked: false,
      isRefining: false,
      hits: toWorkerHits(deduped),
    })
    return
  }

  // Run cross-encoder reranking over top candidates in 2 length-sorted micro-batches before
  // emitting results so the UI never jumps/re-sorts mid-display.
  const toRerank = deduped.slice(0, RERANKER_TOP_K)
  const tail = deduped.slice(RERANKER_TOP_K)
  const indexed = toRerank
    .map((item, idx) => ({
      idx,
      item,
      pairText: item.doc.heading ? `${item.doc.heading}: ${item.doc.text}` : item.doc.text,
    }))
    .sort((a, b) => a.pairText.length - b.pairText.length)

  const mid = Math.ceil(indexed.length / 2)
  const batches = [indexed.slice(0, mid), indexed.slice(mid)].filter((b) => b.length > 0)
  const logitsByIdx = new Float32Array(toRerank.length)

  for (const batch of batches) {
    if (msg.requestId !== latestSearchRequestId) {
      workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
      return
    }
    const inputs = rerankTokenizer(new Array<string>(batch.length).fill(trimmedQuery), {
      text_pair: batch.map((b) => b.pairText),
      padding: true,
      truncation: true,
      max_length: RERANKER_MAX_LENGTH,
    })
    const rerankOutput = (await rerankModel(inputs)) as { logits: { data: Float32Array } }
    const batchLogits = rerankOutput.logits.data
    for (let i = 0; i < batch.length; i++) {
      logitsByIdx[batch[i].idx] = batchLogits[i]
    }
  }

  if (msg.requestId !== latestSearchRequestId) {
    workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
    return
  }

  // Blend temperature-scaled cross-encoder probability equally with the stage-1 bi-encoder +
  // heading/lexical score so noisy MS MARCO logits cannot bury much stronger semantic matches,
  // and project final match percentages monotonically onto [floor, ceiling] above the tail.
  const baseMin = toRerank[toRerank.length - 1].baseScore
  const baseMax = toRerank[0].baseScore
  const floor = tail.length > 0 ? Math.max(baseMin, tail[0].baseScore) : baseMin
  const ceiling = Math.min(0.99, Math.max(baseMax, floor + 0.05))

  const raw = toRerank.map((item, idx) => {
    const prob = 1 / (1 + Math.exp(-logitsByIdx[idx] / RERANKER_TEMP))
    return {
      doc: item.doc,
      rankKey: RERANKER_BLEND * prob + (1 - RERANKER_BLEND) * item.baseScore,
    }
  })

  let rkMin = Infinity
  let rkMax = -Infinity
  for (const entry of raw) {
    if (entry.rankKey < rkMin) rkMin = entry.rankKey
    if (entry.rankKey > rkMax) rkMax = entry.rankKey
  }
  const rkSpan = Math.max(1e-6, rkMax - rkMin)

  const rescored = raw.map((entry) => ({
    doc: entry.doc,
    rankKey: entry.rankKey,
    baseScore: floor + ((entry.rankKey - rkMin) / rkSpan) * (ceiling - floor),
  }))
  rescored.sort((a, b) => b.rankKey - a.rankKey)

  workerScope.postMessage({
    type: 'search-result',
    requestId: msg.requestId,
    elapsedMs: Math.round(performance.now() - started),
    backend: activeBackend,
    reranked: true,
    isRefining: false,
    hits: toWorkerHits([...rescored, ...tail]),
  })
}

function hydrateTimelineRecord(record: OfflineSemanticIndexRecord): void {
  const vectors = new Int8Array(record.vectors)
  const scales = record.scales ? new Float32Array(record.scales) : null
  const decoded = new TextDecoder().decode(record.meta)
  const parsed = JSON.parse(decoded) as TimelineEventMeta[]

  timelineVectors = vectors
  timelineScales = scales
  timelineMeta = Array.isArray(parsed) ? parsed : []
  timelineDimensions = record.dimensions
}

/**
 * Loads the compact (~258 KB) enriched timeline event vector pack from IndexedDB,
 * fetching it once from `/semantic/timeline-v1.*` and caching it locally for offline use.
 */
async function ensureTimelineIndexLoaded(): Promise<void> {
  if (timelineVectors && timelineMeta.length > 0) return
  if (!timelineLoadPromise) {
    timelineLoadPromise = (async () => {
      const existing = await getSemanticIndexRecord(TIMELINE_SEMANTIC_INDEX_KEY)
      if (existing && existing.version >= TIMELINE_SEMANTIC_INDEX_VERSION) {
        hydrateTimelineRecord(existing)
        return
      }

      const manifestRes = await fetch(TIMELINE_MANIFEST_URL)
      if (!manifestRes.ok) {
        throw new Error(
          'Could not load timeline meaning search data. Connect once to cache it offline.',
        )
      }
      const manifest = (await manifestRes.json()) as SemanticIndexManifest

      const [vecRes, scalesRes, metaRes] = await Promise.all([
        fetch(`/semantic/${manifest.vectorsFile}`),
        manifest.scalesFile ? fetch(`/semantic/${manifest.scalesFile}`) : Promise.resolve(null),
        fetch(`/semantic/${manifest.metaFile}`),
      ])

      if (!vecRes.ok || !metaRes.ok || (scalesRes && !scalesRes.ok)) {
        throw new Error('Could not download timeline meaning search vectors.')
      }

      const [vectors, scales, meta] = await Promise.all([
        vecRes.arrayBuffer(),
        scalesRes ? scalesRes.arrayBuffer() : Promise.resolve(undefined),
        metaRes.arrayBuffer(),
      ])

      const record: OfflineSemanticIndexRecord = {
        key: TIMELINE_SEMANTIC_INDEX_KEY,
        translationId: manifest.translationId,
        version: manifest.version,
        modelId: manifest.modelId,
        dtype: manifest.dtype,
        pooling: manifest.pooling,
        queryPrefix: manifest.queryPrefix,
        dimensions: manifest.dimensions,
        chunkCount: manifest.chunkCount,
        vectors,
        scales,
        meta,
        byteLength: vectors.byteLength + (scales?.byteLength ?? 0) + meta.byteLength,
        downloadedAt: Date.now(),
      }

      await putSemanticIndexRecord(record)
      hydrateTimelineRecord(record)
    })().finally(() => {
      timelineLoadPromise = null
    })
  }
  await timelineLoadPromise
}

async function runTimelineSearch(
  msg: Extract<SemanticWorkerRequest, { type: 'search-timeline' }>,
): Promise<void> {
  const started = performance.now()
  await Promise.all([
    ensureInitialized(DEFAULT_OFFLINE_TRANSLATION, Boolean(msg.rerank)),
    ensureTimelineIndexLoaded(),
  ])

  if (!extractor || !activeRecordMeta || !timelineVectors || timelineMeta.length === 0) {
    throw new Error('Could not start timeline Meaning Search. Please try again.')
  }

  const trimmedQuery = msg.query.trim()
  const queryVector = await getOrEmbedQuery(trimmedQuery, activeRecordMeta, extractor)

  const dims = timelineDimensions
  const count = timelineMeta.length
  const vectors = timelineVectors
  const scales = timelineScales
  const lexicalTerms = extractLexicalTerms(trimmedQuery)
  const specificTerms = lexicalTerms.filter((t) => !GENERIC_BIBLE_TERMS.has(t))
  const effectiveTerms = specificTerms.length > 0 ? specificTerms : lexicalTerms

  const scored: Array<{ meta: TimelineEventMeta; vecScore: number; baseScore: number }> = []
  for (let i = 0; i < count; i++) {
    const meta = timelineMeta[i]
    if (!meta) continue
    if (msg.eraId && meta.eraId !== msg.eraId) continue

    const offset = i * dims
    let dot = 0
    for (let d = 0; d < dims; d++) {
      dot += vectors[offset + d] * queryVector[d]
    }
    const vecScore = scales ? dot * scales[i] : dot / 127

    let lexicalBoost = 0
    if (effectiveTerms.length > 0) {
      const matched = countMatchedTerms(meta.summary, effectiveTerms)
      if (matched > 0) {
        const ratio = matched / effectiveTerms.length
        lexicalBoost = HYBRID_LEXICAL_WEIGHT * ratio
      }
    }

    scored.push({
      meta,
      vecScore,
      baseScore: Math.min(1, vecScore + lexicalBoost),
    })
  }

  scored.sort((a, b) => b.baseScore - a.baseScore)

  const minSimilarity = msg.minSimilarity ?? DEFAULT_TIMELINE_MIN_SIMILARITY
  const topBaseScore = scored[0]?.baseScore ?? 0
  const dynamicCutoff =
    topBaseScore >= 0.66 ? Math.max(minSimilarity, topBaseScore - 0.14) : minSimilarity
  const limit = msg.limit ?? DEFAULT_TIMELINE_LIMIT

  const filtered = scored
    .filter((entry) => entry.baseScore >= dynamicCutoff)
    .slice(0, Math.max(limit, TIMELINE_RERANKER_TOP_K))

  const canRerank =
    Boolean(msg.rerank) &&
    Boolean(rerankTokenizer && rerankModel) &&
    filtered.length > 1

  if (!canRerank || !rerankTokenizer || !rerankModel) {
    workerScope.postMessage({
      type: 'timeline-search-result',
      requestId: msg.requestId,
      elapsedMs: Math.round(performance.now() - started),
      backend: activeBackend,
      reranked: false,
      hits: filtered.slice(0, limit).map((entry) => ({
        eventId: entry.meta.id,
        eraId: entry.meta.eraId,
        score: Math.min(1, Math.max(0, entry.baseScore)),
      })),
    })
    return
  }

  const toRerank = filtered.slice(0, TIMELINE_RERANKER_TOP_K)
  const tail = filtered.slice(TIMELINE_RERANKER_TOP_K)
  const indexed = toRerank
    .map((item, idx) => ({ idx, item, pairText: item.meta.summary }))
    .sort((a, b) => a.pairText.length - b.pairText.length)

  const mid = Math.ceil(indexed.length / 2)
  const batches = [indexed.slice(0, mid), indexed.slice(mid)].filter((b) => b.length > 0)
  const logitsByIdx = new Float32Array(toRerank.length)

  for (const batch of batches) {
    if (msg.requestId !== latestTimelineSearchRequestId) {
      workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
      return
    }
    const inputs = rerankTokenizer(new Array<string>(batch.length).fill(trimmedQuery), {
      text_pair: batch.map((b) => b.pairText),
      padding: true,
      truncation: true,
      max_length: RERANKER_MAX_LENGTH,
    })
    const rerankOutput = (await rerankModel(inputs)) as { logits: { data: Float32Array } }
    const batchLogits = rerankOutput.logits.data
    for (let i = 0; i < batch.length; i++) {
      logitsByIdx[batch[i].idx] = batchLogits[i]
    }
  }

  if (msg.requestId !== latestTimelineSearchRequestId) {
    workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
    return
  }

  const baseMin = toRerank[toRerank.length - 1].baseScore
  const baseMax = toRerank[0].baseScore
  const floor = tail.length > 0 ? Math.max(baseMin, tail[0].baseScore) : baseMin
  const ceiling = Math.min(0.99, Math.max(baseMax, floor + 0.05))

  const raw = toRerank.map((item, idx) => {
    const prob = 1 / (1 + Math.exp(-logitsByIdx[idx] / RERANKER_TEMP))
    return {
      meta: item.meta,
      rankKey: RERANKER_BLEND * prob + (1 - RERANKER_BLEND) * item.baseScore,
    }
  })

  let rkMin = Infinity
  let rkMax = -Infinity
  for (const entry of raw) {
    if (entry.rankKey < rkMin) rkMin = entry.rankKey
    if (entry.rankKey > rkMax) rkMax = entry.rankKey
  }
  const rkSpan = Math.max(1e-6, rkMax - rkMin)

  const rescored = raw
    .map((entry) => ({
      meta: entry.meta,
      rankKey: entry.rankKey,
      baseScore: floor + ((entry.rankKey - rkMin) / rkSpan) * (ceiling - floor),
    }))
    .sort((a, b) => b.rankKey - a.rankKey)

  workerScope.postMessage({
    type: 'timeline-search-result',
    requestId: msg.requestId,
    elapsedMs: Math.round(performance.now() - started),
    backend: activeBackend,
    reranked: true,
    hits: [...rescored, ...tail].slice(0, limit).map((entry) => ({
      eventId: entry.meta.id,
      eraId: entry.meta.eraId,
      score: Math.min(1, Math.max(0, entry.baseScore)),
    })),
  })
}

/**
 * Fast, single-embedding semantic lookup tailored for the Command Palette:
 * embeds the query once and scans both BSB passage vectors and (optionally)
 * Timeline event vectors without running the heavy cross-encoder reranker.
 */
async function runPaletteSearch(
  msg: Extract<SemanticWorkerRequest, { type: 'search-palette' }>,
): Promise<void> {
  const started = performance.now()
  await Promise.all([
    ensureInitialized(DEFAULT_OFFLINE_TRANSLATION, false),
    msg.includeTimeline ? ensureTimelineIndexLoaded().catch(() => {}) : Promise.resolve(),
  ])

  if (msg.requestId !== latestPaletteSearchRequestId) {
    workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
    return
  }

  if (!activeVectors || !extractor || !activeRecordMeta) {
    throw new Error('Meaning Search is not ready yet.')
  }

  const trimmedQuery = msg.query.trim()
  const queryVector = await getOrEmbedQuery(trimmedQuery, activeRecordMeta, extractor)

  if (msg.requestId !== latestPaletteSearchRequestId) {
    workerScope.postMessage({ type: 'search-cancelled', requestId: msg.requestId })
    return
  }

  const bibleLimit = msg.bibleLimit ?? 3
  const timelineLimit = msg.timelineLimit ?? 3
  const lexicalTerms = extractLexicalTerms(trimmedQuery)
  const specificTerms = lexicalTerms.filter((t) => !GENERIC_BIBLE_TERMS.has(t))
  const effectiveTerms = specificTerms.length > 0 ? specificTerms : lexicalTerms

  // 1. Fast bi-encoder + light lexical boost scan over BSB passages
  const vecHits = scanVectors(queryVector, {
    minSimilarity: 0.46,
    limit: Math.max(bibleLimit * 6, 18),
  })

  const bibleScored = vecHits.map((hit) => {
    let boost = 0
    if (effectiveTerms.length > 0) {
      const matched = countMatchedTerms(`${hit.doc.heading} ${hit.doc.text}`, effectiveTerms)
      if (matched > 0) {
        boost = HYBRID_LEXICAL_WEIGHT * (matched / effectiveTerms.length)
      }
    }
    return { doc: hit.doc, score: Math.min(1, hit.score + boost) }
  })
  bibleScored.sort((a, b) => b.score - a.score)

  const bibleHits: SemanticWorkerHit[] = []
  const seenChapters = new Map<string, Array<{ start: number; end: number }>>()
  for (const entry of bibleScored) {
    if (bibleHits.length >= bibleLimit) break
    const doc = entry.doc
    const book = BIBLE_BOOKS[doc.bookOrder - 1]
    if (!book) continue
    const chKey = `${doc.bookId}:${doc.chapter}`
    const ranges = seenChapters.get(chKey)
    if (ranges && ranges.some((r) => doc.startVerse <= r.end && doc.endVerse >= r.start)) {
      continue
    }
    if (ranges) ranges.push({ start: doc.startVerse, end: doc.endVerse })
    else seenChapters.set(chKey, [{ start: doc.startVerse, end: doc.endVerse }])

    bibleHits.push({
      bookOrder: doc.bookOrder,
      bookId: doc.bookId,
      bookName: book.name,
      testament: doc.testament,
      chapter: doc.chapter,
      startVerse: doc.startVerse,
      endVerse: doc.endVerse,
      ...(doc.heading ? { heading: doc.heading } : {}),
      score: Math.min(1, Math.max(0, entry.score)),
    })
  }

  // 2. Fast single-pass scan over the 450 enriched timeline events (when enabled & loaded)
  const timelineHits: SemanticTimelineWorkerHit[] = []
  if (msg.includeTimeline && timelineVectors && timelineMeta.length > 0) {
    const dims = timelineDimensions
    const count = timelineMeta.length
    const vectors = timelineVectors
    const scales = timelineScales
    const scoredTimeline: Array<{ meta: TimelineEventMeta; score: number }> = []

    for (let i = 0; i < count; i++) {
      const meta = timelineMeta[i]
      if (!meta) continue
      const offset = i * dims
      let dot = 0
      for (let d = 0; d < dims; d++) {
        dot += vectors[offset + d] * queryVector[d]
      }
      const vecScore = scales ? dot * scales[i] : dot / 127
      let boost = 0
      if (effectiveTerms.length > 0) {
        const matched = countMatchedTerms(meta.summary, effectiveTerms)
        if (matched > 0) {
          boost = HYBRID_LEXICAL_WEIGHT * (matched / effectiveTerms.length)
        }
      }
      scoredTimeline.push({ meta, score: Math.min(1, vecScore + boost) })
    }

    scoredTimeline.sort((a, b) => b.score - a.score)
    const topTimeline = scoredTimeline[0]?.score ?? 0
    const cutoff = topTimeline >= 0.68 ? Math.max(0.56, topTimeline - 0.12) : 0.56

    for (const entry of scoredTimeline) {
      if (timelineHits.length >= timelineLimit) break
      if (entry.score < cutoff) break
      timelineHits.push({
        eventId: entry.meta.id,
        eraId: entry.meta.eraId,
        score: Math.min(1, Math.max(0, entry.score)),
      })
    }
  }

  workerScope.postMessage({
    type: 'palette-search-result',
    requestId: msg.requestId,
    elapsedMs: Math.round(performance.now() - started),
    backend: activeBackend,
    bibleHits,
    timelineHits,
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
    void runDownloadAndInit(translationId, Boolean(msg.enableReranker)).catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        workerScope.postMessage({ type: 'cancelled' })
        return
      }
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not finish setting up Meaning Search. Please try again.',
      })
    })
    return
  }

  if (msg.type === 'init') {
    const translationId = msg.translationId ?? DEFAULT_OFFLINE_TRANSLATION
    void ensureInitialized(translationId, Boolean(msg.enableReranker)).catch((err) => {
      workerScope.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not start Meaning Search. Please try again.',
      })
    })
    return
  }

  if (msg.type === 'enable-reranker') {
    void ensureRerankerLoaded(true)
      .then(() => {
        workerScope.postMessage({
          type: 'reranker-ready',
          backend: activeBackend,
        })
      })
      .catch((err) => {
        workerScope.postMessage({
          type: 'reranker-error',
          message: err instanceof Error ? err.message : 'Could not enable Enhanced Accuracy. Please try again.',
        })
      })
    return
  }

  if (msg.type === 'disable-reranker') {
    rerankTokenizer = null
    rerankModel = null
    return
  }

  if (msg.type === 'search') {
    latestSearchRequestId = msg.requestId
    void runSearch(msg).catch((err) => {
      workerScope.postMessage({
        type: 'search-error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Could not complete Meaning Search. Please try again.',
      })
    })
    return
  }

  if (msg.type === 'search-timeline') {
    latestTimelineSearchRequestId = msg.requestId
    void runTimelineSearch(msg).catch((err) => {
      workerScope.postMessage({
        type: 'search-error',
        requestId: msg.requestId,
        message:
          err instanceof Error
            ? err.message
            : 'Could not complete timeline Meaning Search. Please try again.',
      })
    })
    return
  }

  if (msg.type === 'search-palette') {
    latestPaletteSearchRequestId = msg.requestId
    void runPaletteSearch(msg).catch((err) => {
      workerScope.postMessage({
        type: 'search-error',
        requestId: msg.requestId,
        message:
          err instanceof Error
            ? err.message
            : 'Could not complete quick Meaning Search.',
      })
    })
  }
})

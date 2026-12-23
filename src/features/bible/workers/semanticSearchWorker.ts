import { create, insertMultiple, search, type AnyOrama } from '@orama/orama'
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers'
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
const DEFAULT_MIN_SIMILARITY = 0.42
const DEFAULT_LIMIT = 25
const HYBRID_LEXICAL_WEIGHT = 0.08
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

let activeAbortController: AbortController | null = null
let oramaDb: AnyOrama | null = null
let hasLexicalText = false
let activeVectors: Int8Array | null = null
let activeScales: Float32Array | null = null
let activeDimensions = 384
let docIndexById = new Map<string, number>()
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

function computeChunkCosine(docId: string, queryVector: ReadonlyArray<number>): number {
  if (!activeVectors) return 0
  const idx = docIndexById.get(docId)
  if (idx === undefined) return 0
  const scale = activeScales ? activeScales[idx] : 1 / 127
  const offset = idx * activeDimensions
  let dot = 0
  for (let d = 0; d < activeDimensions; d++) {
    dot += queryVector[d] * (activeVectors[offset + d] * scale)
  }
  return Math.max(0, Math.min(1, dot))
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

async function buildOramaIndex(record: OfflineSemanticIndexRecord): Promise<AnyOrama> {
  const dimensions = record.dimensions
  const chunkCount = record.chunkCount
  const vectors = new Int8Array(record.vectors)
  const scales = record.scales ? new Float32Array(record.scales) : null
  const meta = new Uint16Array(record.meta)

  const offlineChapters = await getAllOfflineChapters(record.translationId)
  const chapterLookup = buildChapterTextLookup(offlineChapters)
  const includeLexical = chapterLookup.size > 0

  const db = create({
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
      embedding: `vector[${dimensions}]`,
    },
  })

  const docs: Array<SemanticChunkDoc & { embedding: number[] }> = []
  const nextDocIndex = new Map<string, number>()

  for (let idx = 0; idx < chunkCount; idx++) {
    const metaOffset = idx * 4
    const bookOrder = meta[metaOffset]
    const chapter = meta[metaOffset + 1]
    const startVerse = meta[metaOffset + 2]
    const endVerse = meta[metaOffset + 3]
    const book = BIBLE_BOOKS[bookOrder - 1]
    if (!book) continue

    const scale = scales ? scales[idx] : 1 / 127
    const vecOffset = idx * dimensions
    const embedding = new Array<number>(dimensions)
    for (let d = 0; d < dimensions; d++) {
      embedding[d] = vectors[vecOffset + d] * scale
    }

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
    nextDocIndex.set(id, idx)
    docs.push({
      id,
      bookId: book.bookId,
      testament: book.testament,
      bookOrder,
      chapter,
      startVerse,
      endVerse,
      heading,
      text,
      embedding,
    })
  }

  insertMultiple(db, docs)
  activeVectors = vectors
  activeScales = scales
  activeDimensions = dimensions
  docIndexById = nextDocIndex
  hasLexicalText = includeLexical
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

  oramaDb = await buildOramaIndex(record)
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

  const trimmedQuery = msg.query.trim()
  const input = `${activeRecordMeta.queryPrefix}${trimmedQuery}`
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
  const hasWhere = Object.keys(where).length > 0

  const limit = msg.limit ?? DEFAULT_LIMIT
  const candidateLimit = Math.max(limit * 3, 80)

  const rawVecResults = search(oramaDb, {
    mode: 'vector',
    vector: {
      value: queryVector,
      property: 'embedding',
    },
    ...(hasWhere ? { where } : {}),
    similarity: msg.minSimilarity ?? DEFAULT_MIN_SIMILARITY,
    limit: candidateLimit,
  })
  const vecResults = rawVecResults instanceof Promise ? await rawVecResults : rawVecResults

  const fused = new Map<string, { doc: SemanticChunkDoc; vecScore: number; boost: number }>()
  for (const hit of vecResults.hits) {
    const doc = hit.document as unknown as SemanticChunkDoc
    fused.set(doc.id, {
      doc,
      vecScore: hit.score,
      boost: 0,
    })
  }

  if (hasLexicalText) {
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

      const rawStrict = search(oramaDb, {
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

      const rawHeadings = search(oramaDb, {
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

  const ranked = Array.from(fused.values())
    .sort((a, b) => b.vecScore + b.boost - (a.vecScore + a.boost))
    .slice(0, limit)

  const hits: SemanticWorkerHit[] = []
  for (const entry of ranked) {
    const doc = entry.doc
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
      score: Math.min(1, entry.vecScore + entry.boost),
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

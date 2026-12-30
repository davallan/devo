#!/usr/bin/env node
/**
 * Builds the compact, enriched semantic vector index for the 450 Theographic
 * Bible Timeline events using the exact same ONNX embedding model (`Xenova/bge-small-en-v1.5`,
 * q8, cls pooling, 384-dim int8 quantized) already used by BSB Meaning Search.
 *
 * Output artifacts written to `public/semantic/`:
 *   - timeline-v1.manifest.json
 *   - timeline-v1.vec.bin     (~173 KB int8 vectors)
 *   - timeline-v1.scales.bin  (~1.8 KB float32 per-vector scales)
 *   - timeline-v1.meta.json   (~65 KB event IDs, eras, and compact enriched summaries)
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env, pipeline } from '@huggingface/transformers'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT_DIR, 'node_modules', '.cache', 'devo-semantic')
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'semantic')

const THEOGRAPHIC_API_BASE = 'https://bible.helloao.org/api/d/theographic'
const BSB_COMPLETE_URL = 'https://bible.helloao.org/api/BSB/complete.json'

const VERSION = 1
const MODEL_ID = 'Xenova/bge-small-en-v1.5'
const DTYPE = 'q8'
const POOLING = 'cls'
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: '
const DIMENSIONS = 384
const BATCH_SIZE = 32
const FETCH_CONCURRENCY = 16

const ERA_LABELS = {
  patriarchs: 'Creation & Patriarchs',
  exodus: 'Exodus & Conquest',
  judges: 'Judges & Ruth',
  'united-kingdom': 'United Kingdom',
  'divided-kingdom': 'Divided Kingdom & Prophets',
  'exile-return': 'Exile & Return',
  'life-of-jesus': 'Life & Ministry of Jesus',
  'early-church': 'Early Church & Apostles',
}

function parseEventStartYear(startDate) {
  if (!startDate) return null
  const match = startDate.trim().match(/^(-?\d+)/)
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  return Number.isFinite(year) ? year : null
}

function formatEventStartDate(startDate) {
  const year = parseEventStartYear(startDate)
  if (year === null) return null
  if (year < 0) return `${Math.abs(year)} BC`
  if (year === 0) return '1 BC'
  return `AD ${year}`
}

function getBiblicalEraForDate(startDate) {
  const year = parseEventStartYear(startDate)
  if (year === null) return 'patriarchs'
  if (year < -1500) return 'patriarchs'
  if (year < -1380) return 'exodus'
  if (year < -1055) return 'judges'
  if (year < -974) return 'united-kingdom'
  if (year < -586) return 'divided-kingdom'
  if (year < -10) return 'exile-return'
  if (year <= 30) return 'life-of-jesus'
  return 'early-church'
}

const NO_SPACE_AFTER_RE = /[“‘([\u2014]$/
const NO_SPACE_BEFORE_RE = /^[,.;:?!’”)\]\u2014]/

function needsSpaceBetween(prev, next) {
  if (!prev || !next) return false
  if (/\s$/.test(prev) || /^\s/.test(next)) return false
  if (NO_SPACE_AFTER_RE.test(prev)) return false
  if (NO_SPACE_BEFORE_RE.test(next)) return false
  return true
}

function extractPlainVerseText(verse) {
  let out = ''
  const appendText = (raw) => {
    if (!raw) return
    if (needsSpaceBetween(out, raw)) out += ' '
    out += raw
  }

  for (const item of verse.content ?? []) {
    if (typeof item === 'string') {
      appendText(item)
    } else if (item && typeof item === 'object') {
      if (typeof item.text === 'string') {
        appendText(item.text)
      } else if ('lineBreak' in item) {
        if (out.length > 0 && !/\s$/.test(out)) out += ' '
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim()
}

function truncateWords(text, maxWords) {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length <= maxWords) return words.join(' ')
  return `${words.slice(0, maxWords).join(' ')}…`
}

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastErr = null
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      return await res.json()
    } catch (err) {
      lastErr = err
      await new Promise((r) => setTimeout(r, 250 * (i + 1)))
    }
  }
  throw lastErr
}

async function loadBsbComplete() {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  const cachePath = path.join(CACHE_DIR, 'bsb-complete.json')
  try {
    const raw = await fs.readFile(cachePath, 'utf8')
    console.log('Loaded cached BSB complete.json')
    return JSON.parse(raw)
  } catch {
    console.log('Downloading BSB complete.json...')
    const data = await fetchJsonWithRetry(BSB_COMPLETE_URL)
    await fs.writeFile(cachePath, JSON.stringify(data), 'utf8')
    return data
  }
}

/**
 * Indexes BSB chapters into fast lookup maps for headings and verse texts:
 * `chapterMap.get("GEN:1") -> { verses: Map<number, string>, headingsByVerse: Map<number, string> }`
 */
function buildBsbLookup(completeData) {
  const map = new Map()
  for (const book of completeData.books ?? []) {
    const bookId = book.id
    for (const ch of book.chapters ?? []) {
      const chNum = ch.chapter?.number
      if (!bookId || typeof chNum !== 'number') continue
      const verses = new Map()
      const headingsByVerse = new Map()
      let pendingHeading = null

      for (const item of ch.chapter?.content ?? []) {
        if (item.type === 'heading') {
          const text = (item.content ?? [])
            .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
          if (text) pendingHeading = text
        } else if (item.type === 'verse' && typeof item.number === 'number') {
          const text = extractPlainVerseText(item)
          if (text) verses.set(item.number, text)
          if (pendingHeading) {
            headingsByVerse.set(item.number, pendingHeading)
            pendingHeading = null
          }
        }
      }

      // Propagate nearest preceding heading forward for quick verse-level heading lookup
      let lastHeading = null
      const maxVerse = Math.max(0, ...verses.keys())
      for (let v = 1; v <= maxVerse; v++) {
        if (headingsByVerse.has(v)) {
          lastHeading = headingsByVerse.get(v)
        } else if (lastHeading) {
          headingsByVerse.set(v, lastHeading)
        }
      }

      map.set(`${bookId}:${chNum}`, { verses, headingsByVerse })
    }
  }
  return map
}

async function loadTheographicEventDetails() {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  const cachePath = path.join(CACHE_DIR, 'theographic-events-details.json')
  try {
    const raw = await fs.readFile(cachePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length >= 400) {
      console.log(`Loaded cached Theographic event details (${parsed.length} events)`)
      return parsed
    }
  } catch {
    // Fall through to fetch
  }

  console.log('Downloading Theographic events list...')
  const listRes = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/events.json`)
  const summaries = listRes.events ?? []
  console.log(`Fetching detailed records for ${summaries.length} events...`)

  const details = new Array(summaries.length)
  let nextIdx = 0
  let completed = 0

  const worker = async () => {
    while (nextIdx < summaries.length) {
      const idx = nextIdx++
      const summary = summaries[idx]
      try {
        const res = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/events/${summary.id}.json`)
        details[idx] = res.event ?? summary
      } catch (err) {
        console.warn(`Warning: failed to fetch event ${summary.id}, falling back to summary:`, err.message)
        details[idx] = { ...summary, participants: [], locations: [], references: [] }
      }
      completed++
      if (completed % 100 === 0 || completed === summaries.length) {
        console.log(`  Fetched ${completed}/${summaries.length} events`)
      }
    }
  }

  await Promise.all(Array.from({ length: FETCH_CONCURRENCY }, () => worker()))
  await fs.writeFile(cachePath, JSON.stringify(details), 'utf8')
  return details
}

function buildEnrichedEventDocs(events, bsbLookup) {
  return events.map((ev) => {
    const eraId = getBiblicalEraForDate(ev.startDate)
    const eraLabel = ERA_LABELS[eraId] ?? 'Biblical History'
    const dateLabel = formatEventStartDate(ev.startDate)

    const participantNames = (ev.participants ?? [])
      .map((p) => p.name)
      .filter(Boolean)
      .slice(0, 10)
    const locationNames = (ev.locations ?? [])
      .map((l) => l.name)
      .filter(Boolean)
      .slice(0, 6)

    const headings = []
    const headingSet = new Set()
    const snippetParts = []
    let snippetWords = 0

    for (const ref of (ev.references ?? []).slice(0, 4)) {
      const chapterData = bsbLookup.get(`${ref.book}:${ref.chapter}`)
      if (!chapterData) continue

      const startV = ref.verse ?? 1
      const endV = Math.min(ref.endVerse ?? startV, startV + 3)

      const h = chapterData.headingsByVerse.get(startV)
      if (h && !headingSet.has(h.toLowerCase()) && headings.length < 3) {
        headingSet.add(h.toLowerCase())
        headings.push(h)
      }

      if (snippetWords < 65) {
        for (let v = startV; v <= endV && snippetWords < 65; v++) {
          const text = chapterData.verses.get(v)
          if (!text) continue
          snippetParts.push(text)
          snippetWords += text.split(/\s+/).length
        }
      }
    }

    const embedParts = [
      `${ev.name}.`,
      `Era: ${eraLabel}${dateLabel ? ` (${dateLabel})` : ''}.`,
    ]
    if (participantNames.length > 0) {
      embedParts.push(`People: ${participantNames.join(', ')}.`)
    }
    if (locationNames.length > 0) {
      embedParts.push(`Places: ${locationNames.join(', ')}.`)
    }
    if (headings.length > 0) {
      embedParts.push(`Passages: ${headings.join('; ')}.`)
    }
    if (snippetParts.length > 0) {
      embedParts.push(`Scripture: ${truncateWords(snippetParts.join(' '), 65)}`)
    }

    // Compact runtime summary used for lightweight lexical boosting & optional cross-encoder reranking
    const summaryParts = [
      `${ev.name} (${eraLabel}${dateLabel ? `, ${dateLabel}` : ''})`,
    ]
    if (participantNames.length > 0) {
      summaryParts.push(`People: ${participantNames.slice(0, 6).join(', ')}`)
    }
    if (locationNames.length > 0) {
      summaryParts.push(`Places: ${locationNames.slice(0, 4).join(', ')}`)
    }
    if (headings.length > 0) {
      summaryParts.push(headings.slice(0, 2).join('; '))
    }

    return {
      id: ev.id,
      name: ev.name,
      eraId,
      dateLabel,
      embedText: embedParts.join(' '),
      summary: summaryParts.join('. '),
    }
  })
}

function quantizeEmbeddings(embeddings, count, dimensions) {
  const vectors = new Int8Array(count * dimensions)
  const scales = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const vec = embeddings[i]
    let maxAbs = 0
    for (let d = 0; d < dimensions; d++) {
      const a = Math.abs(vec[d])
      if (a > maxAbs) maxAbs = a
    }
    const scale = maxAbs > 0 ? maxAbs / 127 : 1
    scales[i] = scale
    const offset = i * dimensions
    for (let d = 0; d < dimensions; d++) {
      vectors[offset + d] = Math.max(-127, Math.min(127, Math.round(vec[d] / scale)))
    }
  }

  return { vectors, scales }
}

function dotQuantized(vectors, scales, idx, queryVec, dimensions) {
  const offset = idx * dimensions
  let sum = 0
  for (let d = 0; d < dimensions; d++) {
    sum += vectors[offset + d] * queryVec[d]
  }
  return sum * scales[idx]
}

async function main() {
  env.cacheDir = path.join(CACHE_DIR, 'hf-models')
  await fs.mkdir(OUTPUT_DIR, { recursive: true })

  const [bsbData, eventDetails] = await Promise.all([
    loadBsbComplete(),
    loadTheographicEventDetails(),
  ])

  const bsbLookup = buildBsbLookup(bsbData)
  const docs = buildEnrichedEventDocs(eventDetails, bsbLookup)
  console.log(`Prepared ${docs.length} enriched timeline event documents.`)

  console.log(`Loading embedding pipeline ${MODEL_ID} (${DTYPE})...`)
  const extractor = await pipeline('feature-extraction', MODEL_ID, { dtype: DTYPE })

  const embeddings = new Array(docs.length)
  for (let start = 0; start < docs.length; start += BATCH_SIZE) {
    const slice = docs.slice(start, start + BATCH_SIZE)
    const texts = slice.map((d) => d.embedText)
    const output = await extractor(texts, { pooling: POOLING, normalize: true })
    const raw = output.data
    for (let i = 0; i < slice.length; i++) {
      embeddings[start + i] = raw.subarray(i * DIMENSIONS, (i + 1) * DIMENSIONS)
    }
    const done = Math.min(docs.length, start + BATCH_SIZE)
    if (done % 128 === 0 || done === docs.length) {
      console.log(`  Embedded ${done}/${docs.length} events`)
    }
  }

  const { vectors, scales } = quantizeEmbeddings(embeddings, docs.length, DIMENSIONS)
  const metaJson = JSON.stringify(
    docs.map((d) => ({
      id: d.id,
      eraId: d.eraId,
      summary: d.summary,
    })),
  )
  const metaBytes = Buffer.from(metaJson, 'utf8')

  const vectorsFile = `timeline-v${VERSION}.vec.bin`
  const scalesFile = `timeline-v${VERSION}.scales.bin`
  const metaFile = `timeline-v${VERSION}.meta.json`
  const manifestFile = `timeline-v${VERSION}.manifest.json`

  await Promise.all([
    fs.writeFile(path.join(OUTPUT_DIR, vectorsFile), Buffer.from(vectors.buffer)),
    fs.writeFile(path.join(OUTPUT_DIR, scalesFile), Buffer.from(scales.buffer)),
    fs.writeFile(path.join(OUTPUT_DIR, metaFile), metaBytes),
  ])

  const manifest = {
    version: VERSION,
    translationId: 'timeline',
    modelId: MODEL_ID,
    dtype: DTYPE,
    pooling: POOLING,
    queryPrefix: QUERY_PREFIX,
    dimensions: DIMENSIONS,
    chunkCount: docs.length,
    vectorsFile,
    scalesFile,
    metaFile,
    vectorsByteLength: vectors.byteLength,
    scalesByteLength: scales.byteLength,
    metaByteLength: metaBytes.byteLength,
    generatedAt: new Date().toISOString(),
  }

  await fs.writeFile(
    path.join(OUTPUT_DIR, manifestFile),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )

  console.log('\nWrote timeline semantic index:')
  console.log(`  ${vectorsFile}: ${(vectors.byteLength / 1024).toFixed(1)} KB`)
  console.log(`  ${scalesFile}: ${(scales.byteLength / 1024).toFixed(1)} KB`)
  console.log(`  ${metaFile}: ${(metaBytes.byteLength / 1024).toFixed(1)} KB`)

  // Run quick qualitative sanity evaluation
  const testQueries = [
    'miracles of healing',
    'covenant promises',
    'faith under trial and courage',
    'prophets confronting kings',
    'Paul missionary journeys',
    'resurrection and eternal hope',
    'creation and the flood',
  ]

  console.log('\nSanity evaluation:')
  for (const q of testQueries) {
    const out = await extractor(`${QUERY_PREFIX}${q}`, { pooling: POOLING, normalize: true })
    const qVec = out.data
    const scored = docs
      .map((doc, i) => ({
        doc,
        score: dotQuantized(vectors, scales, i, qVec, DIMENSIONS),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
    console.log(`\n  Query: "${q}"`)
    for (const hit of scored) {
      console.log(
        `    ${hit.score.toFixed(3)}  [${hit.doc.eraId}] ${hit.doc.name}${hit.doc.dateLabel ? ` (${hit.doc.dateLabel})` : ''}`,
      )
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

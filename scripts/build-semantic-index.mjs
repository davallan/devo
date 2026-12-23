#!/usr/bin/env node
/**
 * One-time / on-demand Node script that downloads BSB `complete.json`,
 * chunks chapters into paragraph/pericope passages, generates 384-dim
 * embeddings via `@huggingface/transformers`, quantizes to `Int8Array`,
 * and writes compact binary artifacts to `public/semantic/`.
 */

import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { create, insertMultiple, search } from '@orama/orama'
import { env, pipeline } from '@huggingface/transformers'

const execFileAsync = promisify(execFile)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT_DIR, 'node_modules', '.cache', 'devo-semantic')
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'semantic')

const BSB_COMPLETE_URL = 'https://bible.helloao.org/api/BSB/complete.json'
const OPENBIBLE_TOPICS_ZIP_URL = 'https://a.openbible.info/data/topic-scores.zip'
const TRANSLATION_ID = 'BSB'
const VERSION = 3
const MODEL_ID = 'Xenova/bge-small-en-v1.5'
const DTYPE = 'q8'
const POOLING = 'cls'
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: '
const DIMENSIONS = 384
const BATCH_SIZE = 32

const MIN_WORDS_FOR_BREAK = 45
const MAX_WORDS_PER_CHUNK = 145
const TINY_TAIL_WORDS = 22
const STRUCTURAL_HEADING_RE = /^(?:Book\s+(?:One|Two|Three|Four|Five)|Psalms?\s+\d+(?:[–-]\d+)?)$/i

const TOPIC_MIN_VERSES = 4
const TOPIC_MIN_SCORE = 3
const TOPIC_MAX_VERSES_PER_TOPIC = 10
const TOPIC_MIN_COSINE = 0.5
const MAX_TOPICS_PER_CHUNK = 4

const OSIS_TO_BOOK_ID = {
  Gen: 'GEN', Exod: 'EXO', Lev: 'LEV', Num: 'NUM', Deut: 'DEU',
  Josh: 'JOS', Judg: 'JDG', Ruth: 'RUT', '1Sam': '1SA', '2Sam': '2SA',
  '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH', Ezra: 'EZR',
  Neh: 'NEH', Esth: 'EST', Job: 'JOB', Ps: 'PSA', Prov: 'PRO',
  Eccl: 'ECC', Song: 'SNG', Isa: 'ISA', Jer: 'JER', Lam: 'LAM',
  Ezek: 'EZK', Dan: 'DAN', Hos: 'HOS', Joel: 'JOL', Amos: 'AMO',
  Obad: 'OBA', Jonah: 'JON', Mic: 'MIC', Nah: 'NAM', Hab: 'HAB',
  Zeph: 'ZEP', Hag: 'HAG', Zech: 'ZEC', Mal: 'MAL',
  Matt: 'MAT', Mark: 'MRK', Luke: 'LUK', John: 'JHN', Acts: 'ACT',
  Rom: 'ROM', '1Cor': '1CO', '2Cor': '2CO', Gal: 'GAL', Eph: 'EPH',
  Phil: 'PHP', Col: 'COL', '1Thess': '1TH', '2Thess': '2TH', '1Tim': '1TI',
  '2Tim': '2TI', Titus: 'TIT', Phlm: 'PHM', Heb: 'HEB', Jas: 'JAS',
  '1Pet': '1PE', '2Pet': '2PE', '1John': '1JN', '2John': '2JN', '3John': '3JN',
  Jude: 'JUD', Rev: 'REV',
}

// Canonical 66-book order matching `src/features/bible/data/bibleBooks.ts`
const BOOK_SPECS = [
  ['GEN', 'Genesis', 'OT'],
  ['EXO', 'Exodus', 'OT'],
  ['LEV', 'Leviticus', 'OT'],
  ['NUM', 'Numbers', 'OT'],
  ['DEU', 'Deuteronomy', 'OT'],
  ['JOS', 'Joshua', 'OT'],
  ['JDG', 'Judges', 'OT'],
  ['RUT', 'Ruth', 'OT'],
  ['1SA', '1 Samuel', 'OT'],
  ['2SA', '2 Samuel', 'OT'],
  ['1KI', '1 Kings', 'OT'],
  ['2KI', '2 Kings', 'OT'],
  ['1CH', '1 Chronicles', 'OT'],
  ['2CH', '2 Chronicles', 'OT'],
  ['EZR', 'Ezra', 'OT'],
  ['NEH', 'Nehemiah', 'OT'],
  ['EST', 'Esther', 'OT'],
  ['JOB', 'Job', 'OT'],
  ['PSA', 'Psalms', 'OT'],
  ['PRO', 'Proverbs', 'OT'],
  ['ECC', 'Ecclesiastes', 'OT'],
  ['SNG', 'Song of Solomon', 'OT'],
  ['ISA', 'Isaiah', 'OT'],
  ['JER', 'Jeremiah', 'OT'],
  ['LAM', 'Lamentations', 'OT'],
  ['EZK', 'Ezekiel', 'OT'],
  ['DAN', 'Daniel', 'OT'],
  ['HOS', 'Hosea', 'OT'],
  ['JOL', 'Joel', 'OT'],
  ['AMO', 'Amos', 'OT'],
  ['OBA', 'Obadiah', 'OT'],
  ['JON', 'Jonah', 'OT'],
  ['MIC', 'Micah', 'OT'],
  ['NAM', 'Nahum', 'OT'],
  ['HAB', 'Habakkuk', 'OT'],
  ['ZEP', 'Zephaniah', 'OT'],
  ['HAG', 'Haggai', 'OT'],
  ['ZEC', 'Zechariah', 'OT'],
  ['MAL', 'Malachi', 'OT'],
  ['MAT', 'Matthew', 'NT'],
  ['MRK', 'Mark', 'NT'],
  ['LUK', 'Luke', 'NT'],
  ['JHN', 'John', 'NT'],
  ['ACT', 'Acts', 'NT'],
  ['ROM', 'Romans', 'NT'],
  ['1CO', '1 Corinthians', 'NT'],
  ['2CO', '2 Corinthians', 'NT'],
  ['GAL', 'Galatians', 'NT'],
  ['EPH', 'Ephesians', 'NT'],
  ['PHP', 'Philippians', 'NT'],
  ['COL', 'Colossians', 'NT'],
  ['1TH', '1 Thessalonians', 'NT'],
  ['2TH', '2 Thessalonians', 'NT'],
  ['1TI', '1 Timothy', 'NT'],
  ['2TI', '2 Timothy', 'NT'],
  ['TIT', 'Titus', 'NT'],
  ['PHM', 'Philemon', 'NT'],
  ['HEB', 'Hebrews', 'NT'],
  ['JAS', 'James', 'NT'],
  ['1PE', '1 Peter', 'NT'],
  ['2PE', '2 Peter', 'NT'],
  ['1JN', '1 John', 'NT'],
  ['2JN', '2 John', 'NT'],
  ['3JN', '3 John', 'NT'],
  ['JUD', 'Jude', 'NT'],
  ['REV', 'Revelation', 'NT'],
]

const BOOK_META_BY_ID = new Map(
  BOOK_SPECS.map(([bookId, name, testament], index) => [
    bookId,
    { bookId, name, testament, order: index + 1 },
  ]),
)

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

function countWords(text) {
  if (!text) return 0
  return text.split(/\s+/).filter(Boolean).length
}

async function loadBsbComplete() {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  const cachePath = path.join(CACHE_DIR, 'bsb-complete.json')
  try {
    const cached = await fs.readFile(cachePath, 'utf8')
    console.log(`Loaded cached BSB complete.json from ${cachePath}`)
    return JSON.parse(cached)
  } catch {
    // Download fresh
  }

  console.log(`Downloading ${BSB_COMPLETE_URL}…`)
  const res = await fetch(BSB_COMPLETE_URL)
  if (!res.ok) {
    throw new Error(`Failed to fetch BSB complete.json (${res.status})`)
  }
  const text = await res.text()
  await fs.writeFile(cachePath, text, 'utf8')
  return JSON.parse(text)
}

/**
 * Chunks a BSB chapter into semantically coherent passages:
 * - Proverbs 10–29 (aphorism collections): 1 standalone proverb per chunk,
 *   with chapter-opening headings scoped only to the immediately following proverb.
 * - All other chapters: paragraph/pericope chunks (~45–145 words) aligned to
 *   section headings and paragraph breaks, with a 1-verse overlap whenever a
 *   long section is split mid-pericope due to length.
 */
function chunkChapter(bookMeta, chapterObj) {
  const chapterNumber = chapterObj.number
  const isAphorismChapter =
    bookMeta.bookId === 'PRO' && chapterNumber >= 10 && chapterNumber <= 29
  const rawChunks = []
  let activeHeading = ''
  let currentVerses = []
  let currentWords = 0

  const flush = (sectionHeading, carryOverlap = false) => {
    if (currentVerses.length === 0) return
    const startVerse = currentVerses[0].number
    const endVerse = currentVerses[currentVerses.length - 1].number
    const bodyText = currentVerses.map((v) => v.text).join(' ')
    rawChunks.push({
      bookOrder: bookMeta.order,
      bookId: bookMeta.bookId,
      bookName: bookMeta.name,
      testament: bookMeta.testament,
      chapter: chapterNumber,
      startVerse,
      endVerse,
      heading: sectionHeading,
      words: currentWords,
      bodyText,
    })

    if (carryOverlap && !isAphorismChapter && currentVerses.length >= 3) {
      const lastVerse = currentVerses[currentVerses.length - 1]
      currentVerses = [lastVerse]
      currentWords = countWords(lastVerse.text)
    } else {
      currentVerses = []
      currentWords = 0
    }

    if (isAphorismChapter) {
      // Proverbs 10–29 chapter headings only summarize the opening proverb
      activeHeading = ''
    }
  }

  for (const item of chapterObj.content ?? []) {
    if (item.type === 'heading') {
      flush(activeHeading)
      const text = Array.isArray(item.content) ? item.content.join(' ').trim() : ''
      if (text && !STRUCTURAL_HEADING_RE.test(text)) {
        activeHeading = text
      }
      continue
    }

    if (item.type === 'hebrew_subtitle') {
      flush(activeHeading)
      continue
    }

    if (item.type === 'line_break') {
      if (isAphorismChapter || currentWords >= MIN_WORDS_FOR_BREAK) {
        flush(activeHeading)
      }
      continue
    }

    if (item.type === 'verse') {
      const plainText = extractPlainVerseText(item)
      if (!plainText) continue

      const verseWords = countWords(plainText)
      const hasInlineHeading = (item.content ?? []).some(
        (sub) => sub && typeof sub === 'object' && 'heading' in sub,
      )
      if (hasInlineHeading && currentVerses.length > 0) {
        flush(activeHeading)
      }

      if (isAphorismChapter && currentVerses.length > 0) {
        flush(activeHeading)
      } else if (currentVerses.length > 0 && currentWords + verseWords > MAX_WORDS_PER_CHUNK) {
        flush(activeHeading, true)
      }

      currentVerses.push({ number: item.number, text: plainText })
      currentWords += verseWords

      const endsWithBreak = (item.content ?? []).some(
        (sub) => sub && typeof sub === 'object' && 'lineBreak' in sub,
      )
      if (isAphorismChapter || (endsWithBreak && currentWords >= MIN_WORDS_FOR_BREAK)) {
        flush(activeHeading)
      }
    }
  }

  flush(activeHeading)

  // Merge tiny trailing chunks into the previous chunk when sharing the same section heading
  const merged = []
  for (const chunk of rawChunks) {
    const prev = merged[merged.length - 1]
    if (
      !isAphorismChapter &&
      prev &&
      chunk.words < TINY_TAIL_WORDS &&
      prev.heading === chunk.heading &&
      prev.endVerse < chunk.startVerse &&
      prev.words + chunk.words <= MAX_WORDS_PER_CHUNK + 40
    ) {
      prev.endVerse = chunk.endVerse
      prev.words += chunk.words
      prev.bodyText = `${prev.bodyText} ${chunk.bodyText}`
    } else {
      merged.push(chunk)
    }
  }

  // Omit book name prefix so common English words ("Job", "Numbers", "Judges", "Acts")
  // do not bias semantic embeddings; keep topical section headings when present.
  return merged.map((chunk) => ({
    ...chunk,
    embedText: chunk.heading ? `${chunk.heading}: ${chunk.bodyText}` : chunk.bodyText,
  }))
}

async function loadOpenBibleTopics() {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  const txtPath = path.join(CACHE_DIR, 'topic-scores.txt')
  try {
    return await fs.readFile(txtPath, 'utf8')
  } catch {
    // Download zip and extract
  }

  console.log(`Downloading ${OPENBIBLE_TOPICS_ZIP_URL}…`)
  const res = await fetch(OPENBIBLE_TOPICS_ZIP_URL)
  if (!res.ok) {
    throw new Error(`Failed to fetch OpenBible topics (${res.status})`)
  }
  const zipPath = path.join(CACHE_DIR, 'topic-scores.zip')
  await fs.writeFile(zipPath, Buffer.from(await res.arrayBuffer()))
  await execFileAsync('unzip', ['-o', '-d', CACHE_DIR, zipPath])
  return await fs.readFile(txtPath, 'utf8')
}

function parseOsisPart(part) {
  const segs = part.trim().split('.')
  if (segs.length !== 3) return null
  const bookId = OSIS_TO_BOOK_ID[segs[0]]
  const chapter = Number.parseInt(segs[1], 10)
  const verse = Number.parseInt(segs[2], 10)
  if (!bookId || !Number.isFinite(chapter) || !Number.isFinite(verse)) return null
  return { bookId, chapter, verse }
}

function parseOsisRange(osis) {
  const parts = osis.split('-')
  const start = parseOsisPart(parts[0])
  if (!start) return null
  if (parts.length === 1) {
    return { bookId: start.bookId, chapter: start.chapter, startVerse: start.verse, endVerse: start.verse }
  }
  const end = parseOsisPart(parts[1])
  if (!end || end.bookId !== start.bookId || end.chapter !== start.chapter) {
    return { bookId: start.bookId, chapter: start.chapter, startVerse: start.verse, endVerse: start.verse }
  }
  return {
    bookId: start.bookId,
    chapter: start.chapter,
    startVerse: Math.min(start.verse, end.verse),
    endVerse: Math.max(start.verse, end.verse),
  }
}

/**
 * Parses OpenBible.info `topic-scores.txt` (CC-BY) into candidate topics indexed by
 * `bookId:chapter`, ready for semantic self-filtering against chunk base embeddings.
 */
function buildCandidateTopicsByChapter(topicsText) {
  const byTopic = new Map()
  const lines = topicsText.split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const [rawTopic, osis, scoreStr] = line.split('\t')
    const topic = (rawTopic || '').trim().toLowerCase()
    const score = Number(scoreStr)
    if (!topic || topic.length < 3 || /\d/.test(topic) || !osis || !Number.isFinite(score)) continue
    if (score < TOPIC_MIN_SCORE) continue
    const range = parseOsisRange(osis)
    if (!range) continue
    let arr = byTopic.get(topic)
    if (!arr) {
      arr = []
      byTopic.set(topic, arr)
    }
    arr.push({ ...range, score })
  }

  /** @type {Map<string, Array<{ topic: string, startVerse: number, endVerse: number, weight: number }>>} */
  const byChapter = new Map()
  const uniqueTopics = new Set()

  for (const [topic, rows] of byTopic) {
    if (rows.length < TOPIC_MIN_VERSES) continue
    rows.sort((a, b) => b.score - a.score)
    const popularity = Math.min(25, rows.length)
    const topRows = rows.slice(0, TOPIC_MAX_VERSES_PER_TOPIC)
    uniqueTopics.add(topic)
    for (const r of topRows) {
      const key = `${r.bookId}:${r.chapter}`
      let list = byChapter.get(key)
      if (!list) {
        list = []
        byChapter.set(key, list)
      }
      list.push({
        topic,
        startVerse: r.startVerse,
        endVerse: r.endVerse,
        weight: r.score * Math.log2(1 + popularity),
      })
    }
  }

  return { byChapter, uniqueTopics: Array.from(uniqueTopics) }
}

function normalizeTopicKey(topic) {
  return topic
    .replace(/^(?:the|a|an|being|having)\s+/i, '')
    .replace(/[^a-z\s]/g, '')
    .trim()
}

async function createExtractor() {
  env.cacheDir = path.join(CACHE_DIR, 'hf-models')
  try {
    return await pipeline('feature-extraction', MODEL_ID, {
      dtype: DTYPE,
    })
  } catch (err) {
    console.warn('Default ONNX backend unavailable, falling back to WASM:', err?.message ?? err)
    return await pipeline('feature-extraction', MODEL_ID, {
      dtype: DTYPE,
      device: 'wasm',
    })
  }
}

async function runSanityBenchmark(extractor, chunks, quantizedVectors, scalesTable) {
  console.log('\nRunning Orama retrieval sanity benchmark…')
  const db = create({
    schema: {
      id: 'string',
      bookId: 'enum',
      testament: 'enum',
      ref: 'string',
      preview: 'string',
      embedding: `vector[${DIMENSIONS}]`,
    },
  })

  const docs = chunks.map((chunk, idx) => {
    const offset = idx * DIMENSIONS
    const scale = scalesTable[idx]
    const vec = new Array(DIMENSIONS)
    for (let d = 0; d < DIMENSIONS; d++) {
      vec[d] = quantizedVectors[offset + d] * scale
    }
    const ref =
      chunk.startVerse === chunk.endVerse
        ? `${chunk.bookName} ${chunk.chapter}:${chunk.startVerse}`
        : `${chunk.bookName} ${chunk.chapter}:${chunk.startVerse}–${chunk.endVerse}`
    return {
      id: `${chunk.bookId}:${chunk.chapter}:${chunk.startVerse}-${chunk.endVerse}`,
      bookId: chunk.bookId,
      testament: chunk.testament,
      ref,
      preview: chunk.bodyText.slice(0, 110),
      embedding: vec,
    }
  })

  insertMultiple(db, docs)

  const testQueries = [
    'peace when feeling anxious or worried',
    'forgiving someone who hurt me',
    'strength when tired and weary',
    'how to pray',
    'loving your enemies',
    'God as a loving shepherd',
    'armor of God spiritual warfare',
    'resurrection of Jesus from the dead',
  ]

  for (const query of testQueries) {
    const output = await extractor(`${QUERY_PREFIX}${query}`, {
      pooling: POOLING,
      normalize: true,
    })
    const queryVec = Array.from(output.data)
    const result = search(db, {
      mode: 'vector',
      vector: { value: queryVec, property: 'embedding' },
      similarity: 0.4,
      limit: 3,
    })
    const topRefs = result.hits
      .map((h) => `${h.document.ref} (${h.score.toFixed(2)})`)
      .join(' | ')
    console.log(`  "${query}" -> ${topRefs}`)
  }
}

async function main() {
  const startTime = Date.now()
  const [complete, topicsText] = await Promise.all([loadBsbComplete(), loadOpenBibleTopics()])
  const { byChapter: candidateTopicsByChapter, uniqueTopics } =
    buildCandidateTopicsByChapter(topicsText)

  const canonicalBooks = complete.books
    .map((apiBook) => {
      const meta = BOOK_META_BY_ID.get(apiBook.id.toUpperCase())
      return meta ? { apiBook, meta } : null
    })
    .filter(Boolean)
    .sort((a, b) => a.meta.order - b.meta.order)

  const chunks = []
  for (const { apiBook, meta } of canonicalBooks) {
    for (const ch of apiBook.chapters) {
      chunks.push(...chunkChapter(meta, ch.chapter))
    }
  }

  console.log(
    `Prepared ${chunks.length.toLocaleString()} passage chunks across ${canonicalBooks.length} books (${uniqueTopics.length.toLocaleString()} OpenBible candidate topics).`,
  )

  console.log(`Loading embedding model ${MODEL_ID} (${DTYPE})…`)
  const extractor = await createExtractor()

  // Pass 1: Embed all base passage chunks into float32
  const floatVectors = new Float32Array(chunks.length * DIMENSIONS)
  const embedStart = Date.now()
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE)
    const inputs = batch.map((c) => c.embedText)
    const output = await extractor(inputs, {
      pooling: POOLING,
      normalize: true,
    })
    const rawData = output.data
    floatVectors.set(rawData.subarray(0, batch.length * DIMENSIONS), i * DIMENSIONS)

    const done = Math.min(chunks.length, i + batch.length)
    if (done % (BATCH_SIZE * 10) === 0 || done === chunks.length) {
      const elapsedSec = ((Date.now() - embedStart) / 1000).toFixed(1)
      const pct = Math.round((done / chunks.length) * 100)
      console.log(`  Pass 1 base embedded ${done}/${chunks.length} (${pct}%) in ${elapsedSec}s`)
    }
  }

  // Embed candidate OpenBible topics and self-filter against base chunk vectors
  // to keep genuine thematic tags while automatically rejecting meme/off-topic tags.
  console.log(`Embedding ${uniqueTopics.length.toLocaleString()} candidate topics for self-filtering…`)
  const topicVectors = new Map()
  const topicStart = Date.now()
  for (let i = 0; i < uniqueTopics.length; i += 64) {
    const batch = uniqueTopics.slice(i, i + 64)
    const output = await extractor(
      batch.map((t) => `${QUERY_PREFIX}${t}`),
      { pooling: POOLING, normalize: true },
    )
    const rawData = output.data
    for (let b = 0; b < batch.length; b++) {
      const offset = b * DIMENSIONS
      topicVectors.set(batch[b], rawData.slice(offset, offset + DIMENSIONS))
    }
  }
  console.log(`  Embedded topics in ${((Date.now() - topicStart) / 1000).toFixed(1)}s.`)

  /** @type {Array<{ idx: number, text: string, topics: string[] }>} */
  const enrichedTargets = []
  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx]
    const chapterCandidates = candidateTopicsByChapter.get(`${chunk.bookId}:${chunk.chapter}`)
    if (!chapterCandidates || chapterCandidates.length === 0) continue

    const chunkOffset = idx * DIMENSIONS
    const scored = []
    for (const cand of chapterCandidates) {
      if (cand.startVerse > chunk.endVerse || cand.endVerse < chunk.startVerse) continue
      const tVec = topicVectors.get(cand.topic)
      if (!tVec) continue
      let dot = 0
      for (let d = 0; d < DIMENSIONS; d++) {
        dot += floatVectors[chunkOffset + d] * tVec[d]
      }
      if (dot >= TOPIC_MIN_COSINE) {
        scored.push({
          topic: cand.topic,
          sim: dot,
          rankScore: dot * Math.log2(1 + cand.weight),
        })
      }
    }

    if (scored.length === 0) continue
    scored.sort((a, b) => b.rankScore - a.rankScore)

    const chosen = []
    const seenKeys = new Set()
    for (const item of scored) {
      const normKey = normalizeTopicKey(item.topic)
      if (!normKey || seenKeys.has(normKey)) continue
      seenKeys.add(normKey)
      chosen.push(item.topic)
      if (chosen.length >= MAX_TOPICS_PER_CHUNK) break
    }

    if (chosen.length > 0) {
      enrichedTargets.push({
        idx,
        topics: chosen,
        text: `${chunk.embedText}\nTopics: ${chosen.join(', ')}`,
      })
    }
  }

  console.log(
    `Enriched ${enrichedTargets.length.toLocaleString()}/${chunks.length.toLocaleString()} chunks with verified OpenBible topics.`,
  )

  // Print sample verified topics to confirm noise/meme tags were rejected
  for (const [bid, ch, v] of [
    ['JHN', 3, 16],
    ['PHP', 4, 6],
    ['ISA', 41, 10],
    ['LUK', 15, 11],
    ['COL', 3, 23],
    ['LAM', 3, 22],
  ]) {
    const hit = enrichedTargets.find((e) => {
      const c = chunks[e.idx]
      return c.bookId === bid && c.chapter === ch && c.startVerse <= v && c.endVerse >= v
    })
    console.log(`  Sample ${bid} ${ch}:${v} topics -> ${hit ? hit.topics.join(', ') : '(none)'}`)
  }

  // Pass 2: Re-embed only enriched chunks
  const pass2Start = Date.now()
  for (let i = 0; i < enrichedTargets.length; i += BATCH_SIZE) {
    const batch = enrichedTargets.slice(i, i + BATCH_SIZE)
    const output = await extractor(
      batch.map((t) => t.text),
      { pooling: POOLING, normalize: true },
    )
    const rawData = output.data
    for (let b = 0; b < batch.length; b++) {
      const srcOffset = b * DIMENSIONS
      const dstOffset = batch[b].idx * DIMENSIONS
      floatVectors.set(rawData.subarray(srcOffset, srcOffset + DIMENSIONS), dstOffset)
    }
    const done = Math.min(enrichedTargets.length, i + batch.length)
    if (done % (BATCH_SIZE * 10) === 0 || done === enrichedTargets.length) {
      const elapsedSec = ((Date.now() - pass2Start) / 1000).toFixed(1)
      const pct = Math.round((done / enrichedTargets.length) * 100)
      console.log(`  Pass 2 enriched ${done}/${enrichedTargets.length} (${pct}%) in ${elapsedSec}s`)
    }
  }

  // Quantize all final float32 vectors to int8 with per-vector max-abs scaling
  const vectors = new Int8Array(chunks.length * DIMENSIONS)
  const scalesTable = new Float32Array(chunks.length)
  const metaTable = new Uint16Array(chunks.length * 4)

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const offset = chunkIdx * DIMENSIONS
    let maxAbs = 0
    for (let d = 0; d < DIMENSIONS; d++) {
      const a = Math.abs(floatVectors[offset + d])
      if (a > maxAbs) maxAbs = a
    }
    const scale = maxAbs > 0 ? maxAbs / 127 : 1 / 127
    const invScale = maxAbs > 0 ? 127 / maxAbs : 127
    scalesTable[chunkIdx] = scale

    for (let d = 0; d < DIMENSIONS; d++) {
      const val = floatVectors[offset + d]
      vectors[offset + d] = Math.max(-127, Math.min(127, Math.round(val * invScale)))
    }

    const chunk = chunks[chunkIdx]
    const metaOffset = chunkIdx * 4
    metaTable[metaOffset] = chunk.bookOrder
    metaTable[metaOffset + 1] = chunk.chapter
    metaTable[metaOffset + 2] = chunk.startVerse
    metaTable[metaOffset + 3] = chunk.endVerse
  }

  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  const vectorsFile = `bsb-v${VERSION}.vec.bin`
  const scalesFile = `bsb-v${VERSION}.scales.bin`
  const metaFile = `bsb-v${VERSION}.meta.bin`
  const manifestFile = `bsb-v${VERSION}.manifest.json`

  const vecBuffer = Buffer.from(vectors.buffer, vectors.byteOffset, vectors.byteLength)
  const scalesBuffer = Buffer.from(scalesTable.buffer, scalesTable.byteOffset, scalesTable.byteLength)
  const metaBuffer = Buffer.from(metaTable.buffer, metaTable.byteOffset, metaTable.byteLength)

  await fs.writeFile(path.join(OUTPUT_DIR, vectorsFile), vecBuffer)
  await fs.writeFile(path.join(OUTPUT_DIR, scalesFile), scalesBuffer)
  await fs.writeFile(path.join(OUTPUT_DIR, metaFile), metaBuffer)

  const manifest = {
    version: VERSION,
    translationId: TRANSLATION_ID,
    modelId: MODEL_ID,
    dtype: DTYPE,
    pooling: POOLING,
    queryPrefix: QUERY_PREFIX,
    dimensions: DIMENSIONS,
    chunkCount: chunks.length,
    vectorsFile,
    scalesFile,
    metaFile,
    vectorsByteLength: vecBuffer.byteLength,
    scalesByteLength: scalesBuffer.byteLength,
    metaByteLength: metaBuffer.byteLength,
    generatedAt: new Date().toISOString(),
  }

  await fs.writeFile(
    path.join(OUTPUT_DIR, manifestFile),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )

  console.log(
    `\nWrote ${vectorsFile} (${(vecBuffer.byteLength / 1024 / 1024).toFixed(2)} MB), ${scalesFile} (${(scalesBuffer.byteLength / 1024).toFixed(1)} KB), and ${metaFile} (${(metaBuffer.byteLength / 1024).toFixed(1)} KB) to public/semantic/`,
  )

  await runSanityBenchmark(extractor, chunks, vectors, scalesTable)

  const totalSec = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log(`\nDone in ${totalSec}s.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

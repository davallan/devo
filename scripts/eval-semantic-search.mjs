#!/usr/bin/env node
/**
 * Evaluation harness for Devo's client-side Semantic Bible Search.
 * Measures Hit@1, MRR@5, Recall@5, and Recall@10 across 36 curated queries
 * spanning emotional/life needs, wisdom, theology, proper nouns, and scoped searches.
 *
 * Usage:
 *   node scripts/eval-semantic-search.mjs [--version 1|2] [--mode vector|hybrid] [--verbose]
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { create, insertMultiple, search } from '@orama/orama'
import {
  AutoModelForSequenceClassification,
  AutoTokenizer,
  env,
  pipeline,
} from '@huggingface/transformers'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT_DIR, 'node_modules', '.cache', 'devo-semantic')
const PUBLIC_SEMANTIC_DIR = path.join(ROOT_DIR, 'public', 'semantic')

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

const GENERIC_BIBLE_TERMS = new Set(['god', 'lord', 'jesus', 'christ', 'people', 'man', 'men', 'heart'])

function countMatchedTerms(haystack, terms) {
  if (!haystack || terms.length === 0) return 0
  const words = haystack.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  if (words.length === 0) return 0
  let matched = 0
  for (const term of terms) {
    const found = words.some(
      (w) => w === term || (term.length >= 4 && w.startsWith(term.slice(0, Math.min(term.length, 6)))),
    )
    if (found) matched++
  }
  return matched
}

function extractLexicalTerms(query) {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
}

/** @type {Array<{ query: string, category: string, testament?: 'OT' | 'NT', expected: Array<[string, number, number, number]> }>} */
const EVAL_CASES = [
  // Emotional / Life
  {
    category: 'emotional',
    query: 'peace when feeling anxious or worried',
    expected: [
      ['PHP', 4, 6, 7],
      ['MAT', 6, 25, 34],
      ['JHN', 14, 27, 27],
      ['1PE', 5, 7, 7],
      ['ISA', 26, 3, 3],
      ['PRO', 12, 25, 25],
    ],
  },
  {
    category: 'emotional',
    query: 'strength when feeling tired and weary',
    expected: [
      ['ISA', 40, 28, 31],
      ['MAT', 11, 28, 30],
      ['2CO', 12, 9, 10],
      ['PHP', 4, 13, 13],
      ['GAL', 6, 9, 9],
      ['PSA', 73, 26, 26],
    ],
  },
  {
    category: 'emotional',
    query: 'comfort in grief and mourning',
    expected: [
      ['PSA', 34, 18, 18],
      ['MAT', 5, 4, 4],
      ['2CO', 1, 3, 4],
      ['REV', 21, 4, 4],
      ['PSA', 23, 4, 4],
      ['PSA', 147, 3, 3],
    ],
  },
  {
    category: 'emotional',
    query: 'feeling lonely and abandoned by God',
    expected: [
      ['DEU', 31, 6, 8],
      ['PSA', 139, 7, 10],
      ['HEB', 13, 5, 5],
      ['ISA', 41, 10, 10],
      ['PSA', 27, 10, 10],
      ['PSA', 22, 1, 2],
    ],
  },
  {
    category: 'emotional',
    query: 'overcoming fear and having courage',
    expected: [
      ['JOS', 1, 9, 9],
      ['2TI', 1, 7, 7],
      ['ISA', 41, 10, 10],
      ['PSA', 27, 1, 1],
      ['PSA', 56, 3, 4],
      ['1JN', 4, 18, 18],
    ],
  },
  {
    category: 'emotional',
    query: 'forgiving someone who deeply hurt me',
    expected: [
      ['MAT', 18, 21, 22],
      ['EPH', 4, 32, 32],
      ['COL', 3, 13, 13],
      ['MAT', 6, 14, 15],
      ['LUK', 6, 37, 37],
      ['LUK', 17, 3, 4],
    ],
  },
  {
    category: 'emotional',
    query: 'controlling anger and being patient',
    expected: [
      ['JAS', 1, 19, 20],
      ['PRO', 15, 1, 1],
      ['EPH', 4, 26, 27],
      ['PRO', 14, 29, 29],
      ['PRO', 16, 32, 32],
      ['PRO', 15, 18, 18],
    ],
  },
  {
    category: 'emotional',
    query: 'dealing with temptation and resisting sin',
    expected: [
      ['1CO', 10, 13, 13],
      ['JAS', 1, 12, 15],
      ['HEB', 4, 15, 16],
      ['MAT', 26, 41, 41],
      ['JAS', 4, 7, 7],
      ['HEB', 2, 18, 18],
    ],
  },
  {
    category: 'emotional',
    query: 'trusting God when plans fail',
    expected: [
      ['PRO', 3, 5, 6],
      ['PRO', 16, 9, 9],
      ['JER', 29, 11, 11],
      ['ROM', 8, 28, 28],
      ['PRO', 19, 21, 21],
      ['PSA', 37, 5, 5],
    ],
  },
  {
    category: 'emotional',
    query: 'gratitude and giving thanks in everything',
    expected: [
      ['1TH', 5, 16, 18],
      ['PSA', 100, 4, 4],
      ['COL', 3, 15, 17],
      ['PSA', 107, 1, 1],
      ['EPH', 5, 20, 20],
      ['PSA', 136, 1, 1],
    ],
  },

  // Practical / Wisdom
  {
    category: 'wisdom',
    query: 'how to pray',
    expected: [
      ['MAT', 6, 5, 13],
      ['LUK', 11, 1, 4],
      ['PHP', 4, 6, 6],
      ['1JN', 5, 14, 15],
      ['ROM', 8, 26, 26],
    ],
  },
  {
    category: 'wisdom',
    query: 'loving your enemies',
    expected: [
      ['MAT', 5, 43, 48],
      ['LUK', 6, 27, 36],
      ['ROM', 12, 14, 21],
      ['PRO', 25, 21, 22],
    ],
  },
  {
    category: 'wisdom',
    query: 'generosity and giving to the poor',
    expected: [
      ['2CO', 9, 6, 8],
      ['PRO', 19, 17, 17],
      ['PRO', 11, 24, 25],
      ['MAT', 6, 1, 4],
      ['ACT', 20, 35, 35],
      ['PRO', 22, 9, 9],
    ],
  },
  {
    category: 'wisdom',
    query: 'warning against greed and love of money',
    expected: [
      ['1TI', 6, 9, 10],
      ['MAT', 6, 24, 24],
      ['LUK', 12, 15, 15],
      ['HEB', 13, 5, 5],
      ['PRO', 15, 27, 27],
      ['ECC', 5, 10, 10],
    ],
  },
  {
    category: 'wisdom',
    query: 'power of words and guarding your tongue',
    expected: [
      ['JAS', 3, 1, 12],
      ['PRO', 18, 21, 21],
      ['PRO', 15, 1, 4],
      ['PRO', 12, 18, 18],
      ['EPH', 4, 29, 29],
      ['PRO', 21, 23, 23],
    ],
  },
  {
    category: 'wisdom',
    query: 'humility and serving others',
    expected: [
      ['PHP', 2, 3, 8],
      ['MRK', 10, 43, 45],
      ['JAS', 4, 6, 10],
      ['1PE', 5, 5, 6],
      ['JHN', 13, 12, 17],
      ['MAT', 23, 11, 12],
    ],
  },
  {
    category: 'wisdom',
    query: 'marriage love between husband and wife',
    expected: [
      ['EPH', 5, 22, 33],
      ['COL', 3, 18, 19],
      ['1PE', 3, 1, 7],
      ['GEN', 2, 24, 24],
      ['PRO', 18, 22, 22],
      ['1CO', 7, 3, 5],
    ],
  },
  {
    category: 'wisdom',
    query: 'hard work and avoiding laziness',
    expected: [
      ['COL', 3, 23, 24],
      ['PRO', 6, 6, 11],
      ['PRO', 10, 4, 4],
      ['2TH', 3, 10, 12],
      ['PRO', 14, 23, 23],
      ['PRO', 12, 24, 24],
      ['PRO', 13, 4, 4],
    ],
  },

  // Theology
  {
    category: 'theology',
    query: 'saved by grace through faith not works',
    expected: [
      ['EPH', 2, 8, 9],
      ['ROM', 3, 23, 28],
      ['TIT', 3, 5, 5],
      ['GAL', 2, 16, 16],
      ['ROM', 11, 6, 6],
      ['2TI', 1, 9, 9],
    ],
  },
  {
    category: 'theology',
    query: 'God as a loving shepherd',
    expected: [
      ['PSA', 23, 1, 6],
      ['JHN', 10, 11, 16],
      ['EZK', 34, 11, 16],
      ['ISA', 40, 11, 11],
    ],
  },
  {
    category: 'theology',
    query: 'armor of God spiritual warfare',
    expected: [
      ['EPH', 6, 10, 18],
      ['2CO', 10, 3, 5],
    ],
  },
  {
    category: 'theology',
    query: 'fruit of the Spirit',
    expected: [['GAL', 5, 22, 23]],
  },
  {
    category: 'theology',
    query: 'what is love patient and kind',
    expected: [
      ['1CO', 13, 4, 8],
      ['1JN', 4, 7, 12],
    ],
  },
  {
    category: 'theology',
    query: 'resurrection of Jesus from the dead',
    expected: [
      ['1CO', 15, 3, 22],
      ['MAT', 28, 1, 10],
      ['LUK', 24, 1, 12],
      ['JHN', 20, 1, 18],
      ['ROM', 6, 4, 9],
    ],
  },
  {
    category: 'theology',
    query: 'God creating the heavens and the earth',
    expected: [
      ['GEN', 1, 1, 5],
      ['JHN', 1, 1, 3],
      ['COL', 1, 16, 16],
      ['PSA', 33, 6, 9],
      ['HEB', 11, 3, 3],
      ['ISA', 45, 18, 18],
    ],
  },
  {
    category: 'theology',
    query: 'eternal life and God love for the world',
    expected: [
      ['JHN', 3, 16, 17],
      ['ROM', 6, 23, 23],
      ['1JN', 4, 9, 10],
      ['JHN', 10, 28, 28],
      ['ROM', 5, 8, 8],
    ],
  },

  // Proper Nouns / Specific Metaphors / Parables
  {
    category: 'specific',
    query: 'Melchizedek priest of God Most High',
    expected: [
      ['GEN', 14, 18, 20],
      ['HEB', 7, 1, 17],
      ['PSA', 110, 4, 4],
      ['HEB', 5, 6, 10],
    ],
  },
  {
    category: 'specific',
    query: 'faith as small as a mustard seed',
    expected: [
      ['MAT', 17, 20, 20],
      ['LUK', 17, 6, 6],
      ['MAT', 13, 31, 32],
      ['MRK', 4, 30, 32],
    ],
  },
  {
    category: 'specific',
    query: 'thorn in the flesh grace is sufficient',
    expected: [['2CO', 12, 7, 10]],
  },
  {
    category: 'specific',
    query: 'good samaritan loving your neighbor',
    expected: [['LUK', 10, 25, 37]],
  },
  {
    category: 'specific',
    query: 'lost son returning home to his father',
    expected: [['LUK', 15, 11, 32]],
  },
  {
    category: 'specific',
    query: 'valley of dry bones coming back to life',
    expected: [['EZK', 37, 1, 14]],
  },

  // Bias & Scoped tests
  {
    category: 'scoped',
    query: 'diligence in your job and career work',
    expected: [
      ['COL', 3, 23, 24],
      ['PRO', 12, 11, 11],
      ['PRO', 14, 23, 23],
      ['ECC', 9, 10, 10],
      ['PRO', 22, 29, 29],
      ['2TH', 3, 10, 12],
      ['PRO', 10, 4, 4],
      ['PRO', 12, 24, 24],
    ],
  },
  {
    category: 'scoped',
    query: 'God faithfulness and mercy every morning',
    testament: 'OT',
    expected: [
      ['LAM', 3, 22, 23],
      ['PSA', 89, 1, 2],
      ['PSA', 36, 5, 5],
      ['DEU', 7, 9, 9],
      ['PSA', 92, 2, 2],
    ],
  },
  {
    category: 'scoped',
    query: 'living sacrifice renewing your mind',
    testament: 'NT',
    expected: [
      ['ROM', 12, 1, 2],
      ['EPH', 4, 22, 24],
    ],
  },
  {
    category: 'scoped',
    query: 'wisdom better than gold and silver',
    testament: 'OT',
    expected: [
      ['PRO', 16, 16, 16],
      ['PRO', 3, 13, 15],
      ['PRO', 8, 10, 11],
      ['PRO', 8, 19, 19],
      ['JOB', 28, 12, 19],
      ['PRO', 22, 1, 1],
    ],
  },
]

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

const STRUCTURAL_HEADING_RE = /^(?:Book\s+(?:One|Two|Three|Four|Five)|Psalms?\s+\d+(?:[–-]\d+)?)$/i

async function buildChapterLookup() {
  const raw = await fs.readFile(path.join(CACHE_DIR, 'bsb-complete.json'), 'utf8')
  const data = JSON.parse(raw)
  const map = new Map()
  for (const book of data.books) {
    for (const chWrapper of book.chapters) {
      const ch = chWrapper.chapter ?? chWrapper
      const isAphorismChapter = book.id === 'PRO' && ch.number >= 10 && ch.number <= 29
      const verses = new Map()
      const headings = new Map()
      let activeHeading = ''
      for (const item of ch.content ?? []) {
        if (item.type === 'heading') {
          const text = Array.isArray(item.content) ? item.content.join(' ').trim() : ''
          activeHeading = text && !STRUCTURAL_HEADING_RE.test(text) ? text : ''
        } else if (item.type === 'verse') {
          verses.set(item.number, extractPlainVerseText(item))
          if (activeHeading) {
            headings.set(item.number, activeHeading)
            if (isAphorismChapter) activeHeading = ''
          }
        }
      }
      map.set(`${book.id}:${ch.number}`, { verses, headings })
    }
  }
  return map
}

function hitMatchesExpected(hit, expectedList) {
  return expectedList.some(
    ([bookId, chapter, start, end]) =>
      hit.bookId === bookId &&
      hit.chapter === chapter &&
      hit.startVerse <= end &&
      hit.endVerse >= start,
  )
}

function parseArgs() {
  const args = process.argv.slice(2)
  let version = null
  let mode = 'vector'
  let verbose = false
  let rrfK = 60
  let lexicalWeight = 0.08
  let rerankModel = null
  let rerankTop = 25
  let rerankBlend = 0.7
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--version' && args[i + 1]) version = Number(args[++i])
    else if (args[i] === '--mode' && args[i + 1]) mode = args[++i]
    else if (args[i] === '--rrf-k' && args[i + 1]) rrfK = Number(args[++i])
    else if (args[i] === '--lex-weight' && args[i + 1]) lexicalWeight = Number(args[++i])
    else if (args[i] === '--rerank' && args[i + 1]) rerankModel = args[++i]
    else if (args[i] === '--rerank-top' && args[i + 1]) rerankTop = Number(args[++i])
    else if (args[i] === '--rerank-blend' && args[i + 1]) rerankBlend = Number(args[++i])
    else if (args[i] === '--verbose') verbose = true
  }
  return { version, mode, verbose, rrfK, lexicalWeight, rerankModel, rerankTop, rerankBlend }
}

async function resolveManifestPath(explicitVersion) {
  if (explicitVersion !== null) {
    return path.join(PUBLIC_SEMANTIC_DIR, `bsb-v${explicitVersion}.manifest.json`)
  }
  const files = await fs.readdir(PUBLIC_SEMANTIC_DIR)
  const manifests = files
    .map((f) => /^bsb-v(\d+)\.manifest\.json$/.exec(f))
    .filter(Boolean)
    .map((m) => ({ version: Number(m[1]), file: m[0] }))
    .sort((a, b) => b.version - a.version)
  if (manifests.length === 0) {
    throw new Error('No bsb-v*.manifest.json found in public/semantic')
  }
  return path.join(PUBLIC_SEMANTIC_DIR, manifests[0].file)
}

function runHybridSearch(
  db,
  queryText,
  queryVector,
  { where, limit, lexicalWeight, getCosine },
) {
  const candidateLimit = Math.max(limit * 4, 80)
  const vecResults = search(db, {
    mode: 'vector',
    vector: { value: queryVector, property: 'embedding' },
    ...(where ? { where } : {}),
    similarity: 0.4,
    limit: candidateLimit,
  })

  const lexicalTerms = extractLexicalTerms(queryText)
  const bm25Term = lexicalTerms.join(' ')

  // 1) Exact-coverage BM25 (threshold: 0 = ALL content terms present).
  //    Skip 1-term common words (count > 120) so generic terms like "pray" or "love"
  //    never override semantic ranking, while rare terms ("Melchizedek") get boosted.
  const strictLexResults = bm25Term
    ? search(db, {
        term: bm25Term,
        properties: ['heading', 'text'],
        boost: { heading: 2.0, text: 1.0 },
        ...(where ? { where } : {}),
        threshold: 0,
        limit: 40,
      })
    : { hits: [], count: 0 }

  // 2) Dedicated BSB section-heading match (rescues named parables & topics like
  //    "Good Samaritan", "Prodigal Son", "Armor of God", "Fruit of the Spirit")
  const headingResults = bm25Term
    ? search(db, {
        term: bm25Term,
        properties: ['heading'],
        ...(where ? { where } : {}),
        threshold: lexicalTerms.length >= 2 ? 0.5 : 0,
        limit: 20,
      })
    : { hits: [], count: 0 }

  const fused = new Map()
  for (const hit of vecResults.hits) {
    const doc = hit.document
    fused.set(doc.id, {
      doc,
      vecScore: hit.score,
      boost: 0,
    })
  }

  const recordBoost = (doc, boost, minCosineForRescue) => {
    const existing = fused.get(doc.id)
    if (existing) {
      if (boost > existing.boost) existing.boost = boost
    } else {
      const cosine = getCosine(doc.id, queryVector)
      if (cosine >= minCosineForRescue) {
        fused.set(doc.id, {
          doc,
          vecScore: cosine,
          boost,
        })
      }
    }
  }

  // Only apply lexical boost when the candidate genuinely covers the query's specific terms
  // (explicitly verified because Orama's threshold:0 can fall back to partial matches).
  const specificTerms = lexicalTerms.filter((t) => !GENERIC_BIBLE_TERMS.has(t))
  const effectiveTerms = specificTerms.length > 0 ? specificTerms : lexicalTerms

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
      const combinedText = `${hit.document.heading ?? ''} ${hit.document.text ?? ''}`
      const matched = countMatchedTerms(combinedText, effectiveTerms)
      if (matched < minNeeded) continue
      const norm = maxScore > 0 ? hit.score / maxScore : 0
      if (norm < 0.4) continue
      recordBoost(hit.document, lexicalWeight * norm, 0.42)
    }
  }

  if (headingResults.hits.length > 0) {
    const maxScore = headingResults.hits[0].score
    const neededHeadingTerms = effectiveTerms.length <= 1 ? 1 : 2
    for (const hit of headingResults.hits) {
      if (effectiveTerms.length === 1 && headingResults.count > 30) break
      const heading = String(hit.document.heading ?? '')
      if (!heading) continue
      const matched = countMatchedTerms(heading, effectiveTerms)
      if (matched < neededHeadingTerms) continue
      const norm = maxScore > 0 ? hit.score / maxScore : 0
      recordBoost(hit.document, lexicalWeight * 1.45 * Math.max(0.65, norm), 0.38)
    }
  }

  return Array.from(fused.values())
    .sort((a, b) => b.vecScore + b.boost - (a.vecScore + a.boost))
    .slice(0, limit)
    .map((entry) => ({
      ...entry.doc,
      score: Math.min(1, entry.vecScore + entry.boost),
      vecScore: entry.vecScore,
    }))
}

async function main() {
  const { version, mode, verbose, rrfK, lexicalWeight, rerankModel, rerankTop, rerankBlend } =
    parseArgs()
  const manifestPath = await resolveManifestPath(version)
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))

  const vecBuf = await fs.readFile(path.join(PUBLIC_SEMANTIC_DIR, manifest.vectorsFile))
  const metaBuf = await fs.readFile(path.join(PUBLIC_SEMANTIC_DIR, manifest.metaFile))
  const scalesBuf = manifest.scalesFile
    ? await fs.readFile(path.join(PUBLIC_SEMANTIC_DIR, manifest.scalesFile))
    : null

  const vectors = new Int8Array(vecBuf.buffer, vecBuf.byteOffset, vecBuf.byteLength)
  const meta = new Uint16Array(metaBuf.buffer, metaBuf.byteOffset, metaBuf.byteLength / 2)
  const scales = scalesBuf
    ? new Float32Array(scalesBuf.buffer, scalesBuf.byteOffset, scalesBuf.byteLength / 4)
    : null

  const chapterLookup = await buildChapterLookup()
  const indexStart = performance.now()

  const db = create({
    schema: {
      id: 'string',
      bookOrder: 'number',
      bookId: 'enum',
      testament: 'enum',
      chapter: 'number',
      startVerse: 'number',
      endVerse: 'number',
      heading: 'string',
      text: 'string',
      embedding: `vector[${manifest.dimensions}]`,
    },
  })

  const docs = []
  const docIndexById = new Map()
  for (let i = 0; i < manifest.chunkCount; i++) {
    const bookOrder = meta[i * 4]
    const chapter = meta[i * 4 + 1]
    const startVerse = meta[i * 4 + 2]
    const endVerse = meta[i * 4 + 3]
    const spec = BOOK_SPECS[bookOrder - 1]
    if (!spec) continue
    const [bookId, bookName, testament] = spec
    const scale = scales ? scales[i] : 1 / 127
    const emb = new Array(manifest.dimensions)
    const offset = i * manifest.dimensions
    for (let d = 0; d < manifest.dimensions; d++) {
      emb[d] = vectors[offset + d] * scale
    }
    const chData = chapterLookup.get(`${bookId}:${chapter}`)
    const parts = []
    let heading = ''
    if (chData) {
      heading = chData.headings.get(startVerse) ?? ''
      for (let v = startVerse; v <= endVerse; v++) {
        const t = chData.verses.get(v)
        if (t) parts.push(t)
      }
    }
    const id = `${bookId}:${chapter}:${startVerse}-${endVerse}`
    docIndexById.set(id, i)
    docs.push({
      id,
      bookOrder,
      bookId,
      bookName,
      testament,
      chapter,
      startVerse,
      endVerse,
      heading,
      text: parts.join(' '),
      embedding: emb,
    })
  }
  insertMultiple(db, docs)
  const indexMs = Math.round(performance.now() - indexStart)

  const getCosine = (id, queryVector) => {
    const idx = docIndexById.get(id)
    if (idx === undefined) return 0
    const scale = scales ? scales[idx] : 1 / 127
    const offset = idx * manifest.dimensions
    let dot = 0
    for (let d = 0; d < manifest.dimensions; d++) {
      dot += queryVector[d] * (vectors[offset + d] * scale)
    }
    return Math.max(0, Math.min(1, dot))
  }

  env.cacheDir = path.join(CACHE_DIR, 'hf-models')
  env.allowRemoteModels = Boolean(rerankModel)
  const extractor = await pipeline('feature-extraction', manifest.modelId, {
    dtype: manifest.dtype,
  })

  let rerankTokenizer = null
  let rerankNet = null
  if (rerankModel) {
    console.log(`Loading cross-encoder reranker ${rerankModel} (q8)…`)
    rerankTokenizer = await AutoTokenizer.from_pretrained(rerankModel)
    rerankNet = await AutoModelForSequenceClassification.from_pretrained(rerankModel, {
      dtype: 'q8',
    })
  }

  let hit1 = 0
  let hit5 = 0
  let hit10 = 0
  let mrr5 = 0
  let mrr10 = 0
  let jobBiasHits = 0
  let totalSearchMs = 0
  let totalRerankMs = 0
  const byCategory = new Map()

  for (const tc of EVAL_CASES) {
    const t0 = performance.now()
    const output = await extractor(`${manifest.queryPrefix}${tc.query}`, {
      pooling: manifest.pooling,
      normalize: true,
    })
    const queryVector = Array.from(output.data)
    const where = tc.testament ? { testament: { eq: tc.testament } } : undefined

    const fetchLimit = rerankModel ? Math.max(rerankTop, 10) : 10
    let hits
    if (mode === 'hybrid') {
      hits = runHybridSearch(db, tc.query, queryVector, {
        where,
        limit: fetchLimit,
        rrfK,
        lexicalWeight,
        getCosine,
      })
    } else {
      const res = search(db, {
        mode: 'vector',
        vector: { value: queryVector, property: 'embedding' },
        ...(where ? { where } : {}),
        similarity: 0.4,
        limit: fetchLimit,
      })
      hits = res.hits.map((h) => ({ ...h.document, score: h.score }))
    }

    if (rerankModel && rerankTokenizer && rerankNet && hits.length > 0) {
      const tr0 = performance.now()
      const candidates = hits.slice(0, rerankTop)
      const pairs = candidates.map((c) => (c.heading ? `${c.heading}: ${c.text}` : c.text))
      const inputs = rerankTokenizer(new Array(pairs.length).fill(tc.query), {
        text_pair: pairs,
        padding: true,
        truncation: true,
        max_length: 256,
      })
      const rerankOut = await rerankNet(inputs)
      const logits = rerankOut.logits.data
      const rescored = candidates.map((hit, idx) => {
        const logit = logits[idx]
        const prob = 1 / (1 + Math.exp(-logit))
        const combined = rerankBlend * prob + (1 - rerankBlend) * hit.score
        return { ...hit, score: combined, rerankLogit: logit }
      })
      rescored.sort((a, b) => b.score - a.score)
      hits = rescored.slice(0, 10)
      totalRerankMs += performance.now() - tr0
    }
    totalSearchMs += performance.now() - t0

    const firstRankIdx = hits.findIndex((h) => hitMatchesExpected(h, tc.expected))
    const rank = firstRankIdx >= 0 ? firstRankIdx + 1 : null

    if (rank === 1) hit1++
    if (rank !== null && rank <= 5) {
      hit5++
      mrr5 += 1 / rank
    }
    if (rank !== null && rank <= 10) {
      hit10++
      mrr10 += 1 / rank
    }

    if (tc.query.includes('job and career')) {
      jobBiasHits = hits.slice(0, 5).filter((h) => h.bookId === 'JOB').length
    }

    const catStats = byCategory.get(tc.category) ?? { n: 0, hit1: 0, hit5: 0, hit10: 0, mrr5: 0 }
    catStats.n++
    if (rank === 1) catStats.hit1++
    if (rank !== null && rank <= 5) {
      catStats.hit5++
      catStats.mrr5 += 1 / rank
    }
    if (rank !== null && rank <= 10) catStats.hit10++
    byCategory.set(tc.category, catStats)

    if (verbose || rank === null || rank > 3) {
      const top3 = hits
        .slice(0, 3)
        .map((h) => `${h.bookId} ${h.chapter}:${h.startVerse}-${h.endVerse}(${h.score.toFixed(2)})`)
        .join(', ')
      console.log(`  [${rank ? `#${rank}` : 'MISS'}] "${tc.query}" -> ${top3}`)
    }
  }

  const n = EVAL_CASES.length
  console.log(`\n=== Eval Summary (v${manifest.version}, mode=${mode}${rerankModel ? `, rerank=${rerankModel} top=${rerankTop} blend=${rerankBlend}` : ''}, chunks=${manifest.chunkCount}, indexMs=${indexMs}ms) ===`)
  console.log(`  Hit@1:      ${hit1}/${n} (${((hit1 / n) * 100).toFixed(1)}%)`)
  console.log(`  Recall@5:   ${hit5}/${n} (${((hit5 / n) * 100).toFixed(1)}%)`)
  console.log(`  Recall@10:  ${hit10}/${n} (${((hit10 / n) * 100).toFixed(1)}%)`)
  console.log(`  MRR@5:      ${(mrr5 / n).toFixed(3)}`)
  console.log(`  MRR@10:     ${(mrr10 / n).toFixed(3)}`)
  console.log(`  Job-bias in top 5 ("job and career"): ${jobBiasHits}/5`)
  console.log(
    `  Avg search+embed: ${(totalSearchMs / n).toFixed(1)} ms/query${rerankModel ? ` (rerank: ${(totalRerankMs / n).toFixed(1)} ms)` : ''}`,
  )
  console.log('  By category:')
  for (const [cat, s] of byCategory) {
    console.log(
      `    ${cat.padEnd(10)} Hit@1=${((s.hit1 / s.n) * 100).toFixed(0)}%  R@5=${((s.hit5 / s.n) * 100).toFixed(0)}%  R@10=${((s.hit10 / s.n) * 100).toFixed(0)}%  MRR@5=${(s.mrr5 / s.n).toFixed(3)}`,
    )
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

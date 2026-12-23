#!/usr/bin/env node
/**
 * Build-time script that parses the public-domain Berean Standard Bible (BSB)
 * translation tables (`bsb_tables.tsv`) and OpenScriptures Strong's Hebrew &
 * Greek dictionaries into compact static assets under `public/strongs/`.
 *
 * Output:
 *   - public/strongs/bsb-strongs-v1.manifest.json
 *   - public/strongs/bsb-strongs-v1.lexicon.json
 *   - public/strongs/bsb-strongs-v1.verses.json
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT_DIR, 'node_modules', '.cache', 'devo-strongs')
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'strongs')

const VERSION = 1
const TRANSLATION_ID = 'BSB'

const BSB_TABLES_URL = 'https://bereanbible.com/bsb_tables.tsv'
const HEBREW_DICT_URL =
  'https://raw.githubusercontent.com/openscriptures/strongs/master/hebrew/strongs-hebrew-dictionary.js'
const GREEK_DICT_URL =
  'https://raw.githubusercontent.com/openscriptures/strongs/master/greek/strongs-greek-dictionary.js'

// Canonical 66-book order matching `src/features/bible/data/bibleBooks.ts`
const BOOK_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation',
]

const BOOK_ORDER_BY_NAME = new Map()
BOOK_NAMES.forEach((name, idx) => {
  BOOK_ORDER_BY_NAME.set(name.toLowerCase(), idx + 1)
})
BOOK_ORDER_BY_NAME.set('psalm', 19)
BOOK_ORDER_BY_NAME.set('song of songs', 22)

async function fetchOrReadCached(filename, url) {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  const cachePath = path.join(CACHE_DIR, filename)
  try {
    return await fs.readFile(cachePath, 'utf8')
  } catch {
    console.log(`Downloading ${url}…`)
    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url} (${res.status})`)
    }
    const text = await res.text()
    await fs.writeFile(cachePath, text, 'utf8')
    return text
  }
}

/** Extracts the JSON object literal from an OpenScriptures `var strongs*Dictionary = {...};` file. */
function parseOpenScripturesDict(jsSource) {
  const start = jsSource.indexOf('{')
  const end = jsSource.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('Could not locate JSON object in OpenScriptures dictionary source.')
  }
  return JSON.parse(jsSource.slice(start, end + 1))
}

function cleanDefText(raw) {
  if (!raw || typeof raw !== 'string') return ''
  return raw.replace(/\s+/g, ' ').trim()
}

function buildDefinition(entry) {
  const strongsDef = cleanDefText(entry.strongs_def)
  const kjvDef = cleanDefText(entry.kjv_def)
  if (strongsDef && kjvDef) {
    // Keep definitions concise and readable
    return strongsDef.length >= 160 ? strongsDef : `${strongsDef} (also: ${kjvDef})`
  }
  return strongsDef || kjvDef || cleanDefText(entry.derivation)
}

function normalizeStrongsCode(prefix, rawNum) {
  const trimmed = (rawNum || '').trim()
  if (!trimmed) return null
  const match = /^0*(\d+)/.exec(trimmed)
  if (!match) return null
  const num = Number.parseInt(match[1], 10)
  if (!Number.isFinite(num) || num <= 0) return null
  return `${prefix}${num}`
}

function cleanEnglishGloss(raw) {
  if (!raw) return ''
  const cleaned = raw
    .replace(/[[\]{}]/g, '')
    .replace(/^[.,;:?!“”‘’'"()\s—–-]+|[.,;:?!“”‘’'"()\s—–-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned === '-' || cleaned === '—' || /^v+$/i.test(cleaned)) return ''
  return cleaned
}

function parseVerseRef(verseIdStr) {
  const match = /^(.+?)\s+(\d+):(\d+)$/.exec(verseIdStr.trim())
  if (!match) return null
  const bookOrder = BOOK_ORDER_BY_NAME.get(match[1].toLowerCase())
  if (!bookOrder) return null
  const chapter = Number.parseInt(match[2], 10)
  const verse = Number.parseInt(match[3], 10)
  if (!Number.isFinite(chapter) || !Number.isFinite(verse)) return null
  return bookOrder * 1_000_000 + chapter * 1_000 + verse
}

async function main() {
  const startTime = Date.now()
  const [tsvText, hebrewJs, greekJs] = await Promise.all([
    fetchOrReadCached('bsb_tables.tsv', BSB_TABLES_URL),
    fetchOrReadCached('strongs-hebrew-dictionary.js', HEBREW_DICT_URL),
    fetchOrReadCached('strongs-greek-dictionary.js', GREEK_DICT_URL),
  ])

  const hebrewDict = parseOpenScripturesDict(hebrewJs)
  const greekDict = parseOpenScripturesDict(greekJs)

  /** @type {Array<[string, string, string, string]>} */
  const lexiconRows = []

  for (const [rawCode, entry] of Object.entries(hebrewDict)) {
    const m = /^H0*(\d+)$/i.exec(rawCode)
    if (!m) continue
    const code = `H${Number.parseInt(m[1], 10)}`
    const lemma = cleanDefText(entry.lemma)
    const translit = cleanDefText(entry.xlit || entry.pron)
    const def = buildDefinition(entry)
    lexiconRows.push([code, lemma, translit, def])
  }

  for (const [rawCode, entry] of Object.entries(greekDict)) {
    const m = /^G0*(\d+)$/i.exec(rawCode)
    if (!m) continue
    const code = `G${Number.parseInt(m[1], 10)}`
    const lemma = cleanDefText(entry.lemma)
    const translit = cleanDefText(entry.translit || entry.xlit)
    const def = buildDefinition(entry)
    lexiconRows.push([code, lemma, translit, def])
  }

  lexiconRows.sort((a, b) => {
    if (a[0][0] !== b[0][0]) return a[0][0] === 'H' ? -1 : 1
    return Number.parseInt(a[0].slice(1), 10) - Number.parseInt(b[0].slice(1), 10)
  })

  console.log(`Parsed ${lexiconRows.length.toLocaleString()} Strong's lexicon entries.`)

  // Parse BSB translation tables into verseId -> Map<code, Set<gloss>>
  const lines = tsvText.split(/\r?\n/)
  /** @type {Map<number, Map<string, Set<string>>>} */
  const verseCodeMap = new Map()
  let currentVerseId = null

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const cols = line.split('\t')
    const rawVerseId = (cols[12] || '').trim()
    if (rawVerseId) {
      currentVerseId = parseVerseRef(rawVerseId)
    }
    if (currentVerseId === null) continue

    const hebCode = normalizeStrongsCode('H', cols[10])
    const grkCode = normalizeStrongsCode('G', cols[11])
    const code = hebCode ?? grkCode
    if (!code) continue

    const gloss = cleanEnglishGloss(cols[18])
    let codeMap = verseCodeMap.get(currentVerseId)
    if (!codeMap) {
      codeMap = new Map()
      verseCodeMap.set(currentVerseId, codeMap)
    }
    let glosses = codeMap.get(code)
    if (!glosses) {
      glosses = new Set()
      codeMap.set(code, glosses)
    }
    if (gloss) {
      glosses.add(gloss)
    }
  }

  /** @type {Record<string, Array<[string] | [string, string]>>} */
  const versesPayload = {}
  let totalMappings = 0
  for (const [verseId, codeMap] of verseCodeMap) {
    /** @type {Array<[string] | [string, string]>} */
    const entries = []
    for (const [code, glosses] of codeMap) {
      totalMappings++
      if (glosses.size > 0) {
        entries.push([code, Array.from(glosses).join('|')])
      } else {
        entries.push([code])
      }
    }
    if (entries.length > 0) {
      versesPayload[String(verseId)] = entries
    }
  }

  console.log(
    `Mapped ${Object.keys(versesPayload).length.toLocaleString()} verses (${totalMappings.toLocaleString()} Strong's occurrences).`,
  )

  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  const lexiconFile = `bsb-strongs-v${VERSION}.lexicon.json`
  const versesFile = `bsb-strongs-v${VERSION}.verses.json`
  const manifestFile = `bsb-strongs-v${VERSION}.manifest.json`

  const lexiconJson = JSON.stringify(lexiconRows)
  const versesJson = JSON.stringify(versesPayload)

  await fs.writeFile(path.join(OUTPUT_DIR, lexiconFile), lexiconJson, 'utf8')
  await fs.writeFile(path.join(OUTPUT_DIR, versesFile), versesJson, 'utf8')

  const lexiconByteLength = Buffer.byteLength(lexiconJson, 'utf8')
  const versesByteLength = Buffer.byteLength(versesJson, 'utf8')

  const manifest = {
    version: VERSION,
    translationId: TRANSLATION_ID,
    lexiconFile,
    versesFile,
    lexiconCount: lexiconRows.length,
    verseCount: Object.keys(versesPayload).length,
    lexiconByteLength,
    versesByteLength,
    generatedAt: new Date().toISOString(),
  }

  await fs.writeFile(
    path.join(OUTPUT_DIR, manifestFile),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )

  console.log(
    `Wrote ${lexiconFile} (${(lexiconByteLength / 1024 / 1024).toFixed(2)} MB) and ${versesFile} (${(versesByteLength / 1024 / 1024).toFixed(2)} MB) to public/strongs/`,
  )

  // Quick sanity check on John 3:16 (43003016) & Psalm 23:1 (19023001)
  console.log('Sanity John 3:16:', JSON.stringify(versesPayload['43003016']))
  console.log('Sanity Psalm 23:1:', JSON.stringify(versesPayload['19023001']))
  console.log('Sanity G25:', JSON.stringify(lexiconRows.find((r) => r[0] === 'G25')))
  console.log('Sanity H2617:', JSON.stringify(lexiconRows.find((r) => r[0] === 'H2617')))
  console.log(`Done in ${((Date.now() - startTime) / 1000).toFixed(1)}s.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

import type { Testament } from '@/features/bible/data/bibleBooks'
import {
  matchesNormalizedPhrase,
  parseSearchQuery,
} from '@/features/bible/lib/bibleSearchTokenizer'
import {
  getOfflineBibleDb,
  type OfflineVerseRecord,
} from '@/features/bible/lib/offlineBibleDb'

const GET_ALL_THRESHOLD = 2000
const MAX_CURSOR_SCAN = 10_000
const MAX_PREFIX_SCAN = 2500
const DEFAULT_RESULT_LIMIT = 50

export interface BibleSearchFilters {
  testament?: Testament
  bookId?: string
  limit?: number
}

export interface BibleSearchMatch {
  id: number
  bookId: string
  bookName: string
  testament: Testament
  chapter: number
  verse: number
  ref: string
  text: string
}

export interface BibleSearchResponse {
  query: string
  totalCount: number
  /** True when the total count was capped early due to a very high-frequency single term. */
  totalCapped: boolean
  hasMore: boolean
  usedPrefixMatch: boolean
  highlightTerms: string[]
  results: BibleSearchMatch[]
}

function toSearchMatch(verse: OfflineVerseRecord): BibleSearchMatch {
  return {
    id: verse.id,
    bookId: verse.bookId,
    bookName: verse.bookName,
    testament: verse.testament,
    chapter: verse.chapter,
    verse: verse.verse,
    ref: verse.ref,
    text: verse.text,
  }
}

function matchesScope(verse: OfflineVerseRecord, filters: BibleSearchFilters): boolean {
  if (filters.testament && verse.testament !== filters.testament) return false
  if (filters.bookId && verse.bookId !== filters.bookId) return false
  return true
}

/**
 * Executes a fast rarest-term full-text search against the IndexedDB `verses`
 * `by_token` multiEntry index, supporting quoted exact phrases, testament/book
 * scoping, canonical ordering, and prefix fallback for single partial terms.
 */
export async function searchOfflineBible(
  rawQuery: string,
  filters: BibleSearchFilters = {},
): Promise<BibleSearchResponse> {
  const parsed = parseSearchQuery(rawQuery)
  const limit = Math.max(1, filters.limit ?? DEFAULT_RESULT_LIMIT)

  if (parsed.requiredTokens.length === 0) {
    return {
      query: parsed.raw,
      totalCount: 0,
      totalCapped: false,
      hasMore: false,
      usedPrefixMatch: false,
      highlightTerms: [],
      results: [],
    }
  }

  const db = await getOfflineBibleDb()
  if (!db) {
    return {
      query: parsed.raw,
      totalCount: 0,
      totalCapped: false,
      hasMore: false,
      usedPrefixMatch: false,
      highlightTerms: parsed.highlightTerms,
      results: [],
    }
  }

  const tx = db.transaction('verses', 'readonly')
  const byToken = tx.store.index('by_token')

  const counts = await Promise.all(
    parsed.requiredTokens.map(async (token) => ({
      token,
      count: await byToken.count(IDBKeyRange.only(token)),
    })),
  )

  counts.sort((a, b) => a.count - b.count)

  // If a single unquoted word has 0 exact matches, try a prefix range lookup
  if (counts[0].count === 0 && parsed.prefixCandidate) {
    const prefix = parsed.prefixCandidate
    const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`)
    const seen = new Map<number, OfflineVerseRecord>()
    let scanned = 0
    let capped = false

    let cursor = await byToken.openCursor(range)
    while (cursor) {
      scanned += 1
      const verse = cursor.value
      if (matchesScope(verse, filters) && !seen.has(verse.id)) {
        seen.set(verse.id, verse)
      }
      if (scanned >= MAX_PREFIX_SCAN) {
        capped = true
        break
      }
      cursor = await cursor.continue()
    }
    await tx.done

    const sorted = Array.from(seen.values()).sort((a, b) => a.id - b.id)
    const results = sorted.slice(0, limit).map(toSearchMatch)
    return {
      query: parsed.raw,
      totalCount: sorted.length,
      totalCapped: capped,
      hasMore: sorted.length > limit || capped,
      usedPrefixMatch: true,
      highlightTerms: parsed.highlightTerms,
      results,
    }
  }

  if (counts[0].count === 0) {
    await tx.done
    return {
      query: parsed.raw,
      totalCount: 0,
      totalCapped: false,
      hasMore: false,
      usedPrefixMatch: false,
      highlightTerms: parsed.highlightTerms,
      results: [],
    }
  }

  const rarestToken = counts[0].token
  const rarestCount = counts[0].count
  const remainingTokens = parsed.requiredTokens.filter((token) => token !== rarestToken)

  const matchesVerse = (verse: OfflineVerseRecord): boolean => {
    if (!matchesScope(verse, filters)) return false
    for (const token of remainingTokens) {
      if (!verse.tokens.includes(token)) return false
    }
    for (const phrase of parsed.phrases) {
      if (!matchesNormalizedPhrase(verse.textLower, phrase)) return false
    }
    return true
  }

  if (rarestCount <= GET_ALL_THRESHOLD) {
    const candidates = await byToken.getAll(IDBKeyRange.only(rarestToken))
    await tx.done

    const matched: OfflineVerseRecord[] = []
    for (const verse of candidates) {
      if (matchesVerse(verse)) {
        matched.push(verse)
      }
    }
    matched.sort((a, b) => a.id - b.id)

    return {
      query: parsed.raw,
      totalCount: matched.length,
      totalCapped: false,
      hasMore: matched.length > limit,
      usedPrefixMatch: false,
      highlightTerms: parsed.highlightTerms,
      results: matched.slice(0, limit).map(toSearchMatch),
    }
  }

  // Stream high-frequency terms via cursor to keep memory bounded on mobile devices
  const results: BibleSearchMatch[] = []
  let totalMatched = 0
  let scanned = 0
  let capped = false

  let cursor = await byToken.openCursor(IDBKeyRange.only(rarestToken))
  while (cursor) {
    scanned += 1
    const verse = cursor.value
    if (matchesVerse(verse)) {
      totalMatched += 1
      if (results.length < limit) {
        results.push(toSearchMatch(verse))
      }
    }
    if (scanned >= MAX_CURSOR_SCAN && results.length >= limit) {
      capped = true
      break
    }
    cursor = await cursor.continue()
  }
  await tx.done

  return {
    query: parsed.raw,
    totalCount: totalMatched,
    totalCapped: capped,
    hasMore: totalMatched > results.length || capped,
    usedPrefixMatch: false,
    highlightTerms: parsed.highlightTerms,
    results,
  }
}

export interface HighlightSegment {
  text: string
  highlight: boolean
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Splits a verse snippet into highlighted and non-highlighted segments for UI rendering.
 */
export function splitHighlightSegments(
  text: string,
  highlightTerms: string[],
  prefixMatch = false,
): HighlightSegment[] {
  const cleaned = highlightTerms
    .map((term) => term.trim())
    .filter((term) => term.length >= 2)
    .sort((a, b) => b.length - a.length)

  if (cleaned.length === 0) {
    return [{ text, highlight: false }]
  }

  const patterns = cleaned.map((term) => {
    const escaped = escapeRegExp(term).replace(/\s+/g, '[\\s\\u2014\\u2013\\-]+')
    return prefixMatch ? `\\b${escaped}\\p{L}*` : `\\b${escaped}(?:['\\u2019]s)?\\b`
  })

  const regex = new RegExp(`(${patterns.join('|')})`, 'giu')
  const segments: HighlightSegment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(regex)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start), highlight: false })
    }
    segments.push({ text: match[0], highlight: true })
    lastIndex = start + match[0].length
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), highlight: false })
  }

  return segments.length > 0 ? segments : [{ text, highlight: false }]
}

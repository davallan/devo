import type { Testament } from '@/features/bible/data/bibleBooks'
import {
  extractStrongsCodesFromTokens,
  matchesNormalizedPhrase,
  parseSearchQuery,
} from '@/features/bible/lib/bibleSearchTokenizer'
import {
  getLexiconEntries,
  getOfflineBibleDb,
  type OfflineLexiconRecord,
  type OfflineVerseRecord,
} from '@/features/bible/lib/offlineBibleDb'

const GET_ALL_THRESHOLD = 2000
const MAX_CURSOR_SCAN = 10_000
const MAX_PREFIX_SCAN = 2500
const DEFAULT_RESULT_LIMIT = 50
const MAX_BOOK_COUNTS = 6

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
  /** Per-verse English words aligned to matched Strong's codes (used for snippet highlighting). */
  strongsHighlightTerms?: string[]
}

export interface BookMatchCount {
  bookId: string
  bookName: string
  count: number
}

export interface BibleSearchResponse {
  query: string
  totalCount: number
  /** True when the total count was capped early due to a very high-frequency single term. */
  totalCapped: boolean
  hasMore: boolean
  usedPrefixMatch: boolean
  highlightTerms: string[]
  /** Top matching books sorted by hit count (populated when unscoped across multiple books). */
  bookCounts: BookMatchCount[]
  /** Strong's lexicon definitions when the query includes Strong's codes (e.g. G26, H2617). */
  strongsEntries: OfflineLexiconRecord[]
  results: BibleSearchMatch[]
}

function toSearchMatch(
  verse: OfflineVerseRecord,
  strongsCodeSet: ReadonlySet<string>,
): BibleSearchMatch {
  let strongsHighlightTerms: string[] | undefined
  if (strongsCodeSet.size > 0 && verse.words && verse.words.length > 0) {
    const matched = new Set<string>()
    for (const word of verse.words) {
      if (word.s && word.s.some((code) => strongsCodeSet.has(code))) {
        matched.add(word.w)
      }
    }
    if (matched.size > 0) {
      strongsHighlightTerms = Array.from(matched)
    }
  }

  return {
    id: verse.id,
    bookId: verse.bookId,
    bookName: verse.bookName,
    testament: verse.testament,
    chapter: verse.chapter,
    verse: verse.verse,
    ref: verse.ref,
    text: verse.text,
    ...(strongsHighlightTerms ? { strongsHighlightTerms } : {}),
  }
}

function matchesScope(verse: OfflineVerseRecord, filters: BibleSearchFilters): boolean {
  if (filters.testament && verse.testament !== filters.testament) return false
  if (filters.bookId && verse.bookId !== filters.bookId) return false
  return true
}

/**
 * Computes a light English inflection stem prefix (min 3–4 chars) for fallback matching
 * when exact keyword lookup returns 0 hits (e.g. "forgiving" -> "forgiv", "shepherds" -> "shepherd").
 */
function buildStemPrefix(token: string): string {
  if (token.length <= 3) return token
  if (token.endsWith('ies') && token.length >= 6) return `${token.slice(0, -3)}y`
  if (token.endsWith('ing') && token.length >= 6) return token.slice(0, -3)
  if (token.endsWith('ed') && token.length >= 5) return token.slice(0, -2)
  if (token.endsWith('es') && token.length >= 5) return token.slice(0, -2)
  if (token.endsWith('s') && !token.endsWith('ss') && token.length >= 4) return token.slice(0, -1)
  return token
}

function matchesAllStems(verse: OfflineVerseRecord, stems: ReadonlyArray<string>): boolean {
  for (const stem of stems) {
    if (stem.length <= 2) {
      if (!verse.tokens.includes(stem)) return false
    } else if (!verse.tokens.some((t) => t.startsWith(stem))) {
      return false
    }
  }
  return true
}

function summarizeBookCounts(
  countsByBook: Map<string, { bookName: string; count: number }>,
  bookScoped: boolean,
): BookMatchCount[] {
  if (bookScoped || countsByBook.size < 2) return []
  return Array.from(countsByBook.entries())
    .map(([bookId, entry]) => ({
      bookId,
      bookName: entry.bookName,
      count: entry.count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_BOOK_COUNTS)
}

function recordBookCount(
  countsByBook: Map<string, { bookName: string; count: number }>,
  verse: OfflineVerseRecord,
): void {
  const existing = countsByBook.get(verse.bookId)
  if (existing) {
    existing.count += 1
  } else {
    countsByBook.set(verse.bookId, { bookName: verse.bookName, count: 1 })
  }
}

/**
 * Executes a fast full-text search against the IndexedDB `verses` store:
 * - Uses `by_book_chapter` directly when scoped to a single book (instant, never capped).
 * - Otherwise uses rarest-term lookup on `by_token`, supporting quoted exact phrases,
 *   testament scoping, top-book breakdown counts, and stemmed prefix fallback on 0 exact hits.
 */
export async function searchOfflineBible(
  rawQuery: string,
  filters: BibleSearchFilters = {},
): Promise<BibleSearchResponse> {
  const parsed = parseSearchQuery(rawQuery)
  const limit = Math.max(1, filters.limit ?? DEFAULT_RESULT_LIMIT)
  const strongsCodes = extractStrongsCodesFromTokens(parsed.requiredTokens)
  const strongsCodeSet = new Set(strongsCodes)
  const hasStrongsCodes = strongsCodes.length > 0
  const nonStrongsHighlightTerms = hasStrongsCodes
    ? parsed.highlightTerms.filter((t) => !strongsCodeSet.has(t.toUpperCase()))
    : parsed.highlightTerms

  const emptyResponse = (
    highlightTerms: string[] = [],
    strongsEntries: OfflineLexiconRecord[] = [],
  ): BibleSearchResponse => ({
    query: parsed.raw,
    totalCount: 0,
    totalCapped: false,
    hasMore: false,
    usedPrefixMatch: false,
    highlightTerms,
    bookCounts: [],
    strongsEntries,
    results: [],
  })

  if (parsed.requiredTokens.length === 0) {
    return emptyResponse()
  }

  const db = await getOfflineBibleDb()
  if (!db) {
    return emptyResponse(nonStrongsHighlightTerms)
  }

  const strongsEntries = hasStrongsCodes ? await getLexiconEntries(strongsCodes) : []

  const matchesExactVerse = (verse: OfflineVerseRecord): boolean => {
    if (!matchesScope(verse, filters)) return false
    for (const token of parsed.requiredTokens) {
      if (!verse.tokens.includes(token)) return false
    }
    for (const phrase of parsed.phrases) {
      if (!matchesNormalizedPhrase(verse.textLower, phrase)) return false
    }
    return true
  }

  // Fast path: when scoped to a single book, scan only that book's verses directly
  if (filters.bookId) {
    const tx = db.transaction('verses', 'readonly')
    const byBookChapter = tx.store.index('by_book_chapter')
    const bookVerses = await byBookChapter.getAll(
      IDBKeyRange.bound([filters.bookId, 0], [filters.bookId, Number.MAX_SAFE_INTEGER]),
    )
    await tx.done

    bookVerses.sort((a, b) => a.id - b.id)

    const exactMatches: OfflineVerseRecord[] = []
    for (const verse of bookVerses) {
      if (matchesExactVerse(verse)) {
        exactMatches.push(verse)
      }
    }

    if (exactMatches.length > 0 || parsed.phrases.length > 0 || hasStrongsCodes) {
      return {
        query: parsed.raw,
        totalCount: exactMatches.length,
        totalCapped: false,
        hasMore: exactMatches.length > limit,
        usedPrefixMatch: false,
        highlightTerms: nonStrongsHighlightTerms,
        bookCounts: [],
        strongsEntries,
        results: exactMatches.slice(0, limit).map((v) => toSearchMatch(v, strongsCodeSet)),
      }
    }

    // Stem/prefix fallback within the single book when exact tokens yield 0 hits
    const stems = parsed.requiredTokens.map(buildStemPrefix)
    const hasPrefixable = stems.some((s) => s.length >= 3)
    if (!hasPrefixable) {
      return emptyResponse(nonStrongsHighlightTerms, strongsEntries)
    }

    const stemMatches: OfflineVerseRecord[] = []
    for (const verse of bookVerses) {
      if (matchesAllStems(verse, stems)) {
        stemMatches.push(verse)
      }
    }

    return {
      query: parsed.raw,
      totalCount: stemMatches.length,
      totalCapped: false,
      hasMore: stemMatches.length > limit,
      usedPrefixMatch: stemMatches.length > 0,
      highlightTerms: stemMatches.length > 0 ? stems : nonStrongsHighlightTerms,
      bookCounts: [],
      strongsEntries,
      results: stemMatches.slice(0, limit).map((v) => toSearchMatch(v, strongsCodeSet)),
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

  // Helper for stem/prefix fallback on unquoted queries when exact token lookup returns 0 hits
  const runStemPrefixFallback = async (): Promise<BibleSearchResponse> => {
    if (parsed.phrases.length > 0 || hasStrongsCodes) {
      return emptyResponse(nonStrongsHighlightTerms, strongsEntries)
    }
    const stems = parsed.requiredTokens.map(buildStemPrefix)
    const anchorCandidates = stems.filter((s) => s.length >= 3)
    if (anchorCandidates.length === 0) {
      return emptyResponse(nonStrongsHighlightTerms, strongsEntries)
    }

    // Pick the longest stem (most selective prefix) to drive the IndexedDB range cursor
    const anchorStem = [...anchorCandidates].sort((a, b) => b.length - a.length)[0]
    const fallbackTx = db.transaction('verses', 'readonly')
    const fallbackByToken = fallbackTx.store.index('by_token')
    const range = IDBKeyRange.bound(anchorStem, `${anchorStem}\uffff`)
    const seen = new Map<number, OfflineVerseRecord>()
    let scanned = 0
    let capped = false

    let cursor = await fallbackByToken.openCursor(range)
    while (cursor) {
      scanned += 1
      const verse = cursor.value
      if (
        matchesScope(verse, filters) &&
        !seen.has(verse.id) &&
        matchesAllStems(verse, stems)
      ) {
        seen.set(verse.id, verse)
      }
      if (scanned >= MAX_PREFIX_SCAN) {
        capped = true
        break
      }
      cursor = await cursor.continue()
    }
    await fallbackTx.done

    const sorted = Array.from(seen.values()).sort((a, b) => a.id - b.id)
    const countsByBook = new Map<string, { bookName: string; count: number }>()
    for (const verse of sorted) {
      recordBookCount(countsByBook, verse)
    }

    return {
      query: parsed.raw,
      totalCount: sorted.length,
      totalCapped: capped,
      hasMore: sorted.length > limit || capped,
      usedPrefixMatch: sorted.length > 0,
      highlightTerms: sorted.length > 0 ? stems : nonStrongsHighlightTerms,
      bookCounts: summarizeBookCounts(countsByBook, false),
      strongsEntries,
      results: sorted.slice(0, limit).map((v) => toSearchMatch(v, strongsCodeSet)),
    }
  }

  if (counts[0].count === 0) {
    await tx.done
    return await runStemPrefixFallback()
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
    const countsByBook = new Map<string, { bookName: string; count: number }>()
    for (const verse of candidates) {
      if (matchesVerse(verse)) {
        matched.push(verse)
        recordBookCount(countsByBook, verse)
      }
    }

    if (matched.length === 0) {
      return await runStemPrefixFallback()
    }

    matched.sort((a, b) => a.id - b.id)

    return {
      query: parsed.raw,
      totalCount: matched.length,
      totalCapped: false,
      hasMore: matched.length > limit,
      usedPrefixMatch: false,
      highlightTerms: nonStrongsHighlightTerms,
      bookCounts: summarizeBookCounts(countsByBook, false),
      strongsEntries,
      results: matched.slice(0, limit).map((v) => toSearchMatch(v, strongsCodeSet)),
    }
  }

  // Stream high-frequency terms via cursor to keep memory bounded on mobile devices
  const results: BibleSearchMatch[] = []
  const countsByBook = new Map<string, { bookName: string; count: number }>()
  let totalMatched = 0
  let scanned = 0
  let capped = false

  let cursor = await byToken.openCursor(IDBKeyRange.only(rarestToken))
  while (cursor) {
    scanned += 1
    const verse = cursor.value
    if (matchesVerse(verse)) {
      totalMatched += 1
      recordBookCount(countsByBook, verse)
      if (results.length < limit) {
        results.push(toSearchMatch(verse, strongsCodeSet))
      }
    }
    if (scanned >= MAX_CURSOR_SCAN && results.length >= limit) {
      capped = true
      break
    }
    cursor = await cursor.continue()
  }
  await tx.done

  if (totalMatched === 0) {
    return await runStemPrefixFallback()
  }

  return {
    query: parsed.raw,
    totalCount: totalMatched,
    totalCapped: capped,
    hasMore: totalMatched > results.length || capped,
    usedPrefixMatch: false,
    highlightTerms: nonStrongsHighlightTerms,
    bookCounts: summarizeBookCounts(countsByBook, false),
    strongsEntries,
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

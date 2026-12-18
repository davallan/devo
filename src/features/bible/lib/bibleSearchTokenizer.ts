import type { ChapterVerse } from 'free-use-bible-api'

type VerseContentItem = ChapterVerse['content'][number]

const STRONGS_TERM_RE = /^([hg])0*(\d+)$/i
const COMBINING_MARKS_RE = /[\u0300-\u036f]/g
const CURLY_APOSTROPHE_RE = /[\u2018\u2019\u02bc]/g
const SPLIT_RE = /[\s\u2014\u2013\-/]+/
const OUTER_PUNCT_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu
const NON_WORD_RE = /[^\p{L}\p{N}]+/gu
const CLOSING_PUNCT_START_RE = /^[,.;:!?)\]}”’"']/

/**
 * Extracts clean plain text from a BSB `ChapterVerse`, skipping footnote
 * markers and subheadings while preserving word spacing across prose and poetry.
 */
export function extractPlainVerseText(verse: ChapterVerse): string {
  let out = ''
  let needsSeparator = false
  let prevWasFootnote = false

  const appendText = (raw: string, forceBreakBefore = false) => {
    if (!raw) return
    const needsSpace =
      out.length > 0 &&
      (forceBreakBefore || needsSeparator) &&
      !/\s$/.test(out) &&
      !/^\s/.test(raw) &&
      !CLOSING_PUNCT_START_RE.test(raw)

    if (needsSpace) {
      out += ' '
    }
    out += raw
    needsSeparator = false
    prevWasFootnote = false
  }

  for (const item of verse.content as VerseContentItem[]) {
    if (typeof item === 'string') {
      appendText(item)
      continue
    }

    if (typeof item !== 'object' || item === null) continue

    if ('text' in item && typeof item.text === 'string') {
      const isPoemLine = 'poem' in item && item.poem !== undefined
      const isDescriptive = 'descriptive' in item && Boolean(item.descriptive)
      appendText(item.text, (isPoemLine && !prevWasFootnote) || isDescriptive)
      if (isDescriptive) {
        needsSeparator = true
      }
      continue
    }

    if ('lineBreak' in item) {
      needsSeparator = true
      prevWasFootnote = false
      continue
    }

    if ('noteId' in item) {
      prevWasFootnote = true
    }
  }

  return out.replace(/\s+/g, ' ').trim()
}

/** Normalizes text for case- and diacritic-insensitive substring/phrase comparisons. */
export function normalizeForPhraseMatch(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .replace(CURLY_APOSTROPHE_RE, "'")
    .toLowerCase()
    .replace(/[\u2014\u2013\-/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normalizes a single raw term into one or more searchable tokens.
 * Strong's codes (`G0025`, `h0430`) normalize to `g25` / `h430`.
 * Possessives (`God's`, `Jesus'`) emit both collapsed and base stem forms when indexing.
 */
export function normalizeTermTokens(rawTerm: string, includePossessiveStem: boolean): string[] {
  const normalized = rawTerm
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .replace(CURLY_APOSTROPHE_RE, "'")
    .toLowerCase()
    .replace(OUTER_PUNCT_RE, '')

  if (!normalized) return []

  const strongsMatch = STRONGS_TERM_RE.exec(normalized)
  if (strongsMatch) {
    return [`${strongsMatch[1].toLowerCase()}${strongsMatch[2]}`]
  }

  const results: string[] = []
  const collapsed = normalized.replace(/'/g, '').replace(NON_WORD_RE, '')
  if (collapsed) {
    results.push(collapsed)
  }

  if (includePossessiveStem) {
    if (normalized.endsWith("'s")) {
      const stem = normalized.slice(0, -2).replace(/'/g, '').replace(NON_WORD_RE, '')
      if (stem && stem !== collapsed) {
        results.push(stem)
      }
    } else if (normalized.endsWith("s'")) {
      const stem = normalized.slice(0, -1).replace(/'/g, '').replace(NON_WORD_RE, '')
      if (stem && stem !== collapsed) {
        results.push(stem)
      }
    }
  }

  return results
}

/** Tokenizes plain verse text into a deduplicated array of normalized index tokens. */
export function tokenizeForIndex(text: string): string[] {
  if (!text) return []
  const tokens = new Set<string>()
  const parts = text
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .replace(CURLY_APOSTROPHE_RE, "'")
    .toLowerCase()
    .split(SPLIT_RE)

  for (const part of parts) {
    if (!part) continue
    for (const token of normalizeTermTokens(part, true)) {
      tokens.add(token)
    }
  }

  return Array.from(tokens)
}

export interface ParsedBibleSearchQuery {
  raw: string
  /** Deduplicated required tokens derived from both quoted phrases and unquoted terms. */
  requiredTokens: string[]
  /** Normalized exact phrases extracted from quoted segments. */
  phrases: string[]
  /** Original highlight terms (lowercased, punctuation-trimmed) for snippet highlighting. */
  highlightTerms: string[]
  /** Whether the query has a trailing incomplete word suitable for prefix fallback. */
  prefixCandidate: string | null
}

const QUOTED_PHRASE_RE = /["\u201c]([^"\u201d]+)["\u201d]/g

/** Parses a user search query into required tokens, exact phrases, and highlight terms. */
export function parseSearchQuery(rawQuery: string): ParsedBibleSearchQuery {
  const raw = rawQuery.trim()
  if (!raw) {
    return {
      raw: '',
      requiredTokens: [],
      phrases: [],
      highlightTerms: [],
      prefixCandidate: null,
    }
  }

  const phrases: string[] = []
  const requiredSet = new Set<string>()
  const highlightSet = new Set<string>()

  const remainder = raw.replace(QUOTED_PHRASE_RE, (_match, inner: string) => {
    const normalizedPhrase = normalizeForPhraseMatch(inner)
    if (normalizedPhrase) {
      phrases.push(normalizedPhrase)
      highlightSet.add(normalizedPhrase)
      for (const word of normalizedPhrase.split(/\s+/)) {
        for (const token of normalizeTermTokens(word, false)) {
          requiredSet.add(token)
        }
      }
    }
    return ' '
  })

  const unquotedParts = remainder
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .replace(CURLY_APOSTROPHE_RE, "'")
    .toLowerCase()
    .split(SPLIT_RE)
    .filter(Boolean)

  for (const part of unquotedParts) {
    const tokens = normalizeTermTokens(part, false)
    for (const token of tokens) {
      requiredSet.add(token)
      highlightSet.add(token)
    }
  }

  const requiredTokens = Array.from(requiredSet)
  const isSingleUnquotedWord =
    phrases.length === 0 &&
    requiredTokens.length === 1 &&
    requiredTokens[0].length >= 3 &&
    !STRONGS_TERM_RE.test(requiredTokens[0])

  return {
    raw,
    requiredTokens,
    phrases,
    highlightTerms: Array.from(highlightSet),
    prefixCandidate: isSingleUnquotedWord ? requiredTokens[0] : null,
  }
}

/** Checks whether a normalized phrase appears on word boundaries inside a normalized verse string. */
export function matchesNormalizedPhrase(normalizedVerseText: string, normalizedPhrase: string): boolean {
  if (!normalizedPhrase) return true
  const escaped = normalizedPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'u')
  return re.test(normalizedVerseText)
}

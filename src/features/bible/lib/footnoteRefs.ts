import type { ChapterFootnote } from 'free-use-bible-api'
import { BIBLE_BOOKS, clampChapter, getBibleBook } from '@/features/bible/data/bibleBooks'
import type { BsbChapterData } from '@/features/bible/lib/bsbApi'

export interface SelectedVerseFootnote {
  key: string
  noteId: number
  marker?: string
  bookId: string
  chapter: number
  verse: number
  text: string
}

/** Builds TanStack Router search params for navigating to a footnote scripture reference. */
export function buildFootnoteReferenceSearch(
  bookId: string,
  chapter: number,
  verse?: number,
  endVerse?: number,
  referrer?: { bookId?: string; chapter?: number; verse?: number },
) {
  return {
    book: bookId,
    chapter,
    ...(verse !== undefined && verse >= 1 ? { verse } : {}),
    ...(verse !== undefined && endVerse !== undefined && endVerse > verse
      ? { endVerse }
      : {}),
    ...(referrer?.bookId && referrer.chapter !== undefined
      ? {
          fromBook: referrer.bookId,
          fromChapter: referrer.chapter,
          ...(referrer.verse !== undefined && referrer.verse >= 1
            ? { fromVerse: referrer.verse }
            : {}),
        }
      : {}),
  }
}

/**
 * Collects footnotes belonging to the currently selected verses while preserving
 * full-chapter caller letters (`a`, `b`, `c`, ...) so they match inline superscripts.
 */
export function collectSelectedVerseFootnotes(
  chapters: ReadonlyArray<BsbChapterData>,
  selectedKeys: ReadonlyArray<string>,
): SelectedVerseFootnote[] {
  if (chapters.length === 0 || selectedKeys.length === 0) return []
  const selectedKeySet = new Set(selectedKeys)
  const collected: SelectedVerseFootnote[] = []

  for (const ch of chapters) {
    const footnotes = ch.chapter.footnotes ?? []
    if (footnotes.length === 0) continue
    const markers = getFootnoteMarkerMap(footnotes)

    for (const fn of footnotes) {
      const verse = fn.reference?.verse
      if (verse === undefined) continue
      if (!selectedKeySet.has(`${ch.bookName}|${ch.chapterNumber}|${verse}`)) continue

      collected.push({
        key: `${ch.bookId}-${ch.chapterNumber}-${fn.noteId}`,
        noteId: fn.noteId,
        marker: markers.get(fn.noteId),
        bookId: ch.bookId,
        chapter: ch.chapterNumber,
        verse,
        text: fn.text,
      })
    }
  }

  return collected
}

/** Finds the chapter and verse location for a footnote `noteId` within loaded chapters. */
export function findFootnoteLocation(
  chapters: ReadonlyArray<BsbChapterData>,
  noteId: number,
): { bookName: string; chapter: number; verse: number } | null {
  for (const ch of chapters) {
    for (const fn of ch.chapter.footnotes ?? []) {
      if (fn.noteId === noteId && fn.reference?.verse !== undefined) {
        return {
          bookName: ch.bookName,
          chapter: ch.chapterNumber,
          verse: fn.reference.verse,
        }
      }
    }
  }
  return null
}

export type FootnoteSegment =
  | { kind: 'text'; text: string }
  | {
      kind: 'ref'
      text: string
      bookId: string
      chapter: number
      verse?: number
      endVerse?: number
    }

const BOOK_NAME_TO_ID = new Map<string, string>()
for (const book of BIBLE_BOOKS) {
  BOOK_NAME_TO_ID.set(book.name.toLowerCase(), book.bookId)
}
BOOK_NAME_TO_ID.set('psalm', 'PSA')
BOOK_NAME_TO_ID.set('song of songs', 'SNG')

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const BOOK_NAMES_SORTED = Array.from(BOOK_NAME_TO_ID.keys()).sort((a, b) => b.length - a.length)
const BOOK_NAMES_ALTERNATION = BOOK_NAMES_SORTED.map(escapeRegex).join('|')

// Matches full scripture references like "2 Corinthians 4:6", "Psalm 91:11–12", "Luke 6:27-28"
const STANDALONE_REF_REGEX = new RegExp(
  `\\b(${BOOK_NAMES_ALTERNATION})\\s+(\\d+):(\\d+)(?:[–-](\\d+)(?::(\\d+))?)?`,
  'gi',
)

// Matches HelloAO machine-readable pipe tags like "|2CO 4:6", "|PSA 91:11-12", "|PSA 23"
const PIPE_TAG_REGEX = /\|([1-3]?[A-Z]{2,3})\s+(\d+)(?::(\d+)(?:[-–](\d+)(?::(\d+))?)?)?/g

function parseVerseBounds(
  rawVerse: string | undefined,
  rawEndFirst: string | undefined,
  rawEndSecond: string | undefined,
): { verse?: number; endVerse?: number } {
  if (!rawVerse) return {}
  const verse = Number.parseInt(rawVerse, 10)
  if (!Number.isFinite(verse) || verse < 1) return {}
  // Cross-chapter spans (e.g. Gen 1:26-2:3) end in a later chapter, so only highlight the start verse.
  if (rawEndSecond) return { verse }
  if (rawEndFirst) {
    const endVerse = Number.parseInt(rawEndFirst, 10)
    if (Number.isFinite(endVerse) && endVerse > verse) {
      return { verse, endVerse }
    }
  }
  return { verse }
}

function formatAutoMarker(index: number): string {
  let n = index
  let result = ''
  while (n >= 0) {
    result = String.fromCharCode(97 + (n % 26)) + result
    n = Math.floor(n / 26) - 1
  }
  return result
}

/** Maps each footnote `noteId` in a chapter to its concise inline caller label (`a`, `b`, `c`, ...). */
export function getFootnoteMarkerMap(footnotes: ChapterFootnote[]): Map<number, string> {
  const markers = new Map<number, string>()
  let autoIdx = 0
  for (const fn of footnotes) {
    if (fn.caller && fn.caller !== '+') {
      markers.set(fn.noteId, fn.caller)
    } else {
      markers.set(fn.noteId, formatAutoMarker(autoIdx))
      autoIdx += 1
    }
  }
  return markers
}

function splitPlainTextRefs(text: string): FootnoteSegment[] {
  if (!text) return []
  const segments: FootnoteSegment[] = []
  STANDALONE_REF_REGEX.lastIndex = 0
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = STANDALONE_REF_REGEX.exec(text)) !== null) {
    const bookName = match[1].toLowerCase()
    const rawChapter = Number.parseInt(match[2], 10)
    const bookId = BOOK_NAME_TO_ID.get(bookName)
    const book = getBibleBook(bookId)
    if (!book || !Number.isFinite(rawChapter)) continue

    const bounds = parseVerseBounds(match[3], match[4], match[5])
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', text: text.slice(lastIndex, match.index) })
    }
    segments.push({
      kind: 'ref',
      text: match[0],
      bookId: book.bookId,
      chapter: clampChapter(book, rawChapter),
      ...bounds,
    })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', text: text.slice(lastIndex) })
  }
  return segments
}

function getBookAliases(bookId: string, canonicalName: string): string[] {
  const aliases = [canonicalName]
  if (bookId === 'PSA') aliases.push('Psalm')
  if (bookId === 'SNG') aliases.push('Song of Songs')
  return aliases
}

/**
 * Strips HelloAO `|BOOK CH:V` abbreviations from BSB footnotes and extracts
 * clickable in-app scripture reference segments.
 */
export function parseFootnoteSegments(rawText: string): FootnoteSegment[] {
  if (!rawText) return []

  const segments: FootnoteSegment[] = []
  let cursor = 0
  PIPE_TAG_REGEX.lastIndex = 0
  let pipeMatch: RegExpExecArray | null

  while ((pipeMatch = PIPE_TAG_REGEX.exec(rawText)) !== null) {
    const bookId = pipeMatch[1]
    const rawChapter = Number.parseInt(pipeMatch[2], 10)
    const book = getBibleBook(bookId)

    if (!book || !Number.isFinite(rawChapter)) {
      continue
    }

    const beforePipe = rawText.slice(cursor, pipeMatch.index)
    const chapter = clampChapter(book, rawChapter)
    const aliasesPattern = getBookAliases(book.bookId, book.name).map(escapeRegex).join('|')
    const precedingRefRegex = new RegExp(
      `((?:${aliasesPattern})\\s+${rawChapter}(?::(\\d+)(?:[–-](\\d+)(?::(\\d+))?)?)?)$`,
      'i',
    )
    const precedingMatch = precedingRefRegex.exec(beforePipe)

    if (precedingMatch) {
      const prefix = beforePipe.slice(0, precedingMatch.index)
      const bounds = pipeMatch[3]
        ? parseVerseBounds(pipeMatch[3], pipeMatch[4], pipeMatch[5])
        : parseVerseBounds(precedingMatch[2], precedingMatch[3], precedingMatch[4])
      segments.push(...splitPlainTextRefs(prefix))
      segments.push({
        kind: 'ref',
        text: precedingMatch[1],
        bookId: book.bookId,
        chapter,
        ...bounds,
      })
    } else {
      segments.push(...splitPlainTextRefs(beforePipe))
    }

    cursor = pipeMatch.index + pipeMatch[0].length
  }

  if (cursor < rawText.length) {
    segments.push(...splitPlainTextRefs(rawText.slice(cursor)))
  }

  return segments
}

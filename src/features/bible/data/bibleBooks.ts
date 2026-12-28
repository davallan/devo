export type Testament = 'OT' | 'NT'

export interface BibleBook {
  name: string
  bookId: string
  chapters: number
  testament: Testament
}

export interface BiblePosition {
  bookId: string
  chapter: number
}

export const BIBLE_BOOKS: readonly BibleBook[] = [
  // Old Testament (canonical order, matching BSB API bookId and chapter counts)
  { name: 'Genesis', bookId: 'GEN', chapters: 50, testament: 'OT' },
  { name: 'Exodus', bookId: 'EXO', chapters: 40, testament: 'OT' },
  { name: 'Leviticus', bookId: 'LEV', chapters: 27, testament: 'OT' },
  { name: 'Numbers', bookId: 'NUM', chapters: 36, testament: 'OT' },
  { name: 'Deuteronomy', bookId: 'DEU', chapters: 34, testament: 'OT' },
  { name: 'Joshua', bookId: 'JOS', chapters: 24, testament: 'OT' },
  { name: 'Judges', bookId: 'JDG', chapters: 21, testament: 'OT' },
  { name: 'Ruth', bookId: 'RUT', chapters: 4, testament: 'OT' },
  { name: '1 Samuel', bookId: '1SA', chapters: 31, testament: 'OT' },
  { name: '2 Samuel', bookId: '2SA', chapters: 24, testament: 'OT' },
  { name: '1 Kings', bookId: '1KI', chapters: 22, testament: 'OT' },
  { name: '2 Kings', bookId: '2KI', chapters: 25, testament: 'OT' },
  { name: '1 Chronicles', bookId: '1CH', chapters: 29, testament: 'OT' },
  { name: '2 Chronicles', bookId: '2CH', chapters: 36, testament: 'OT' },
  { name: 'Ezra', bookId: 'EZR', chapters: 10, testament: 'OT' },
  { name: 'Nehemiah', bookId: 'NEH', chapters: 13, testament: 'OT' },
  { name: 'Esther', bookId: 'EST', chapters: 10, testament: 'OT' },
  { name: 'Job', bookId: 'JOB', chapters: 42, testament: 'OT' },
  { name: 'Psalms', bookId: 'PSA', chapters: 150, testament: 'OT' },
  { name: 'Proverbs', bookId: 'PRO', chapters: 31, testament: 'OT' },
  { name: 'Ecclesiastes', bookId: 'ECC', chapters: 12, testament: 'OT' },
  { name: 'Song of Solomon', bookId: 'SNG', chapters: 8, testament: 'OT' },
  { name: 'Isaiah', bookId: 'ISA', chapters: 66, testament: 'OT' },
  { name: 'Jeremiah', bookId: 'JER', chapters: 52, testament: 'OT' },
  { name: 'Lamentations', bookId: 'LAM', chapters: 5, testament: 'OT' },
  { name: 'Ezekiel', bookId: 'EZK', chapters: 48, testament: 'OT' },
  { name: 'Daniel', bookId: 'DAN', chapters: 12, testament: 'OT' },
  { name: 'Hosea', bookId: 'HOS', chapters: 14, testament: 'OT' },
  { name: 'Joel', bookId: 'JOL', chapters: 3, testament: 'OT' },
  { name: 'Amos', bookId: 'AMO', chapters: 9, testament: 'OT' },
  { name: 'Obadiah', bookId: 'OBA', chapters: 1, testament: 'OT' },
  { name: 'Jonah', bookId: 'JON', chapters: 4, testament: 'OT' },
  { name: 'Micah', bookId: 'MIC', chapters: 7, testament: 'OT' },
  { name: 'Nahum', bookId: 'NAM', chapters: 3, testament: 'OT' },
  { name: 'Habakkuk', bookId: 'HAB', chapters: 3, testament: 'OT' },
  { name: 'Zephaniah', bookId: 'ZEP', chapters: 3, testament: 'OT' },
  { name: 'Haggai', bookId: 'HAG', chapters: 2, testament: 'OT' },
  { name: 'Zechariah', bookId: 'ZEC', chapters: 14, testament: 'OT' },
  { name: 'Malachi', bookId: 'MAL', chapters: 4, testament: 'OT' },

  // New Testament
  { name: 'Matthew', bookId: 'MAT', chapters: 28, testament: 'NT' },
  { name: 'Mark', bookId: 'MRK', chapters: 16, testament: 'NT' },
  { name: 'Luke', bookId: 'LUK', chapters: 24, testament: 'NT' },
  { name: 'John', bookId: 'JHN', chapters: 21, testament: 'NT' },
  { name: 'Acts', bookId: 'ACT', chapters: 28, testament: 'NT' },
  { name: 'Romans', bookId: 'ROM', chapters: 16, testament: 'NT' },
  { name: '1 Corinthians', bookId: '1CO', chapters: 16, testament: 'NT' },
  { name: '2 Corinthians', bookId: '2CO', chapters: 13, testament: 'NT' },
  { name: 'Galatians', bookId: 'GAL', chapters: 6, testament: 'NT' },
  { name: 'Ephesians', bookId: 'EPH', chapters: 6, testament: 'NT' },
  { name: 'Philippians', bookId: 'PHP', chapters: 4, testament: 'NT' },
  { name: 'Colossians', bookId: 'COL', chapters: 4, testament: 'NT' },
  { name: '1 Thessalonians', bookId: '1TH', chapters: 5, testament: 'NT' },
  { name: '2 Thessalonians', bookId: '2TH', chapters: 3, testament: 'NT' },
  { name: '1 Timothy', bookId: '1TI', chapters: 6, testament: 'NT' },
  { name: '2 Timothy', bookId: '2TI', chapters: 4, testament: 'NT' },
  { name: 'Titus', bookId: 'TIT', chapters: 3, testament: 'NT' },
  { name: 'Philemon', bookId: 'PHM', chapters: 1, testament: 'NT' },
  { name: 'Hebrews', bookId: 'HEB', chapters: 13, testament: 'NT' },
  { name: 'James', bookId: 'JAS', chapters: 5, testament: 'NT' },
  { name: '1 Peter', bookId: '1PE', chapters: 5, testament: 'NT' },
  { name: '2 Peter', bookId: '2PE', chapters: 3, testament: 'NT' },
  { name: '1 John', bookId: '1JN', chapters: 5, testament: 'NT' },
  { name: '2 John', bookId: '2JN', chapters: 1, testament: 'NT' },
  { name: '3 John', bookId: '3JN', chapters: 1, testament: 'NT' },
  { name: 'Jude', bookId: 'JUD', chapters: 1, testament: 'NT' },
  { name: 'Revelation', bookId: 'REV', chapters: 22, testament: 'NT' },
]

export const OT_BOOKS: readonly BibleBook[] = BIBLE_BOOKS.filter((b) => b.testament === 'OT')
export const NT_BOOKS: readonly BibleBook[] = BIBLE_BOOKS.filter((b) => b.testament === 'NT')

const DEFAULT_BIBLE_POSITION: BiblePosition = { bookId: 'GEN', chapter: 1 }

const LAST_POSITION_STORAGE_KEY = 'devo:bible_last_position:v1'

const BOOKS_BY_ID = new Map(BIBLE_BOOKS.map((book) => [book.bookId, book]))

/** Looks up a canonical book spec by its BSB three-letter book identifier. */
export function getBibleBook(bookId: string | undefined): BibleBook | undefined {
  if (!bookId) return undefined
  return BOOKS_BY_ID.get(bookId.trim().toUpperCase())
}

/** Clamps a chapter number to the valid 1..chapters range for the given book. */
export function clampChapter(book: BibleBook, chapter: number | undefined): number {
  if (typeof chapter !== 'number' || !Number.isFinite(chapter)) return 1
  const rounded = Math.trunc(chapter)
  if (rounded < 1) return 1
  if (rounded > book.chapters) return book.chapters
  return rounded
}

/** Returns the previous or next chapter across canonical book boundaries, or null at edges. */
export function getAdjacentChapter(
  bookId: string,
  chapter: number,
  delta: -1 | 1,
): { book: BibleBook; chapter: number } | null {
  const index = BIBLE_BOOKS.findIndex((b) => b.bookId === bookId.trim().toUpperCase())
  if (index === -1) return null

  const currentBook = BIBLE_BOOKS[index]
  const currentChapter = clampChapter(currentBook, chapter)

  if (delta > 0) {
    if (currentChapter < currentBook.chapters) {
      return { book: currentBook, chapter: currentChapter + 1 }
    }
    const nextBook = BIBLE_BOOKS[index + 1]
    return nextBook ? { book: nextBook, chapter: 1 } : null
  }

  if (currentChapter > 1) {
    return { book: currentBook, chapter: currentChapter - 1 }
  }
  const prevBook = BIBLE_BOOKS[index - 1]
  return prevBook ? { book: prevBook, chapter: prevBook.chapters } : null
}

const SHORT_BOOK_ABBREVIATIONS: Readonly<Record<string, string>> = {
  gn: 'GEN',
  ex: 'EXO',
  ps: 'PSA',
  mt: 'MAT',
  mk: 'MRK',
  lk: 'LUK',
  jn: 'JHN',
  rm: 'ROM',
}

const BOOK_ONLY_IGNORED_TERMS = new Set(['son', 'the'])

function findClosestBibleBook(
  bookQuery: string,
  options?: { strictPrefixOnly?: boolean },
): BibleBook | undefined {
  const normalized = bookQuery.trim().toLowerCase()
  const compact = normalized.replace(/\s+/g, '')
  if (!normalized || !compact) return undefined

  const abbrevId = SHORT_BOOK_ABBREVIATIONS[compact]
  if (abbrevId) {
    return BOOKS_BY_ID.get(abbrevId)
  }

  const exact = BIBLE_BOOKS.find(
    (b) =>
      b.name.toLowerCase() === normalized ||
      b.bookId.toLowerCase() === compact,
  )
  if (exact) return exact

  const prefixMatches = BIBLE_BOOKS.filter(
    (b) =>
      b.name.toLowerCase().startsWith(normalized) ||
      b.name.toLowerCase().replace(/\s+/g, '').startsWith(compact) ||
      b.bookId.toLowerCase().startsWith(compact),
  )
  if (prefixMatches.length > 0) {
    // Prefer the closest length match (e.g. "jud" -> Jude over Judges, "joh" -> John)
    return prefixMatches.reduce((best, candidate) =>
      candidate.name.length < best.name.length ? candidate : best,
    )
  }

  // Match base names of numbered books when typing e.g. "corinthians", "timothy", "samuel"
  if (normalized.length >= 4) {
    const numberedBaseMatch = BIBLE_BOOKS.find((b) => {
      const stripped = b.name.toLowerCase().replace(/^[1-3]\s+/, '')
      return stripped !== b.name.toLowerCase() && stripped.startsWith(normalized)
    })
    if (numberedBaseMatch) return numberedBaseMatch
  }

  if (options?.strictPrefixOnly) return undefined

  return BIBLE_BOOKS.find(
    (b) =>
      b.name.toLowerCase().includes(normalized) ||
      b.name.toLowerCase().replace(/\s+/g, '').includes(compact),
  )
}

/**
 * Parses quick reference queries like "john 3", "ps 23", "1 jn 3", "John 3:16",
 * or "Romans 8:28-30" into a book, chapter, and optional verse range.
 * When `allowBookOnly` is true, book-only queries like "John", "Psalms", or "1 cor"
 * resolve to the closest matching book at chapter 1.
 */
export function parseBibleReferenceQuery(
  query: string,
  options?: { allowBookOnly?: boolean },
): { book: BibleBook; chapter: number; verse?: number; endVerse?: number } | null {
  const trimmed = query.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null

  const match = /^(.+?)\s+(\d+)(?::(\d+)(?:\s*[-\u2013]\s*(\d+))?)?$/.exec(trimmed)
  if (match) {
    const bookQuery = match[1].trim().toLowerCase()
    const chapterNum = Number.parseInt(match[2], 10)
    if (!bookQuery || !Number.isFinite(chapterNum) || chapterNum < 1) return null

    const verseNum = match[3] ? Number.parseInt(match[3], 10) : undefined
    const rawEndVerse = match[4] ? Number.parseInt(match[4], 10) : undefined
    const endVerseNum =
      verseNum !== undefined && rawEndVerse !== undefined && rawEndVerse >= verseNum
        ? rawEndVerse
        : undefined

    const matchedBook = findClosestBibleBook(bookQuery)
    if (!matchedBook || chapterNum > matchedBook.chapters) return null
    return {
      book: matchedBook,
      chapter: clampChapter(matchedBook, chapterNum),
      ...(verseNum !== undefined && verseNum >= 1 ? { verse: verseNum } : {}),
      ...(endVerseNum !== undefined ? { endVerse: endVerseNum } : {}),
    }
  }

  if (!options?.allowBookOnly) return null

  // Only match clean book-name shapes (optional leading 1-3 + letters/spaces)
  if (!/^(?:[1-3]\s*)?[a-z][a-z\s]*$/i.test(trimmed)) return null

  const normalized = trimmed.toLowerCase()
  const compact = normalized.replace(/\s+/g, '')
  const isKnownShortAbbrev = Object.hasOwn(SHORT_BOOK_ABBREVIATIONS, compact)
  if (!isKnownShortAbbrev && compact.length < 3) return null
  if (BOOK_ONLY_IGNORED_TERMS.has(compact)) return null

  const matchedBook = findClosestBibleBook(normalized, { strictPrefixOnly: true })
  if (!matchedBook) return null

  return {
    book: matchedBook,
    chapter: 1,
  }
}

/** Validates and normalizes an unknown position payload, falling back to Genesis 1. */
export function normalizeBiblePosition(raw: unknown): BiblePosition {
  if (!raw || typeof raw !== 'object') return DEFAULT_BIBLE_POSITION
  const candidate = raw as Partial<BiblePosition>
  const book = getBibleBook(typeof candidate.bookId === 'string' ? candidate.bookId : undefined)
  if (!book) return DEFAULT_BIBLE_POSITION
  return {
    bookId: book.bookId,
    chapter: clampChapter(book, candidate.chapter),
  }
}

/** Loads the user's last-read full Bible position from localStorage, defaulting to Genesis 1. */
export function loadLastBiblePosition(): BiblePosition {
  if (typeof window === 'undefined') return DEFAULT_BIBLE_POSITION
  try {
    const raw = window.localStorage.getItem(LAST_POSITION_STORAGE_KEY)
    if (!raw) return DEFAULT_BIBLE_POSITION
    return normalizeBiblePosition(JSON.parse(raw))
  } catch {
    return DEFAULT_BIBLE_POSITION
  }
}

/** Saves the user's last-read full Bible position to localStorage. */
export function saveLastBiblePosition(bookId: string, chapter: number): void {
  if (typeof window === 'undefined') return
  const book = getBibleBook(bookId)
  if (!book) return
  try {
    window.localStorage.setItem(
      LAST_POSITION_STORAGE_KEY,
      JSON.stringify({ bookId: book.bookId, chapter: clampChapter(book, chapter) }),
    )
  } catch {
    // Ignore storage quota errors
  }
}

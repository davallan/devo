import { BIBLE_BOOKS, type BibleBook, getBibleBook } from '@/features/bible/data/bibleBooks'

export interface BookmarkEntry {
  key: string
  bookId: string
  book: BibleBook
  chapter: number
  /** Verse number, or null for a whole-chapter bookmark. */
  verse: number | null
  reference: string
  createdAt: number
  canonicalOrder: number
}

const BOOK_INDEX_BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.bookId, index]))

/**
 * Builds a compact normalized bookmark key:
 * - Verse bookmark: `BOOKID:CHAPTER:VERSE` (e.g. `JHN:3:16`)
 * - Chapter bookmark: `BOOKID:CHAPTER` (e.g. `PSA:23`)
 */
export function makeBookmarkKey(bookId: string, chapter: number, verse?: number | null): string {
  const normalizedBookId = bookId.trim().toUpperCase()
  if (typeof verse === 'number' && Number.isInteger(verse) && verse >= 1) {
    return `${normalizedBookId}:${chapter}:${verse}`
  }
  return `${normalizedBookId}:${chapter}`
}

export function parseBookmarkKey(
  key: string,
  createdAt: number,
): BookmarkEntry | null {
  const parts = key.split(':')
  if (parts.length !== 2 && parts.length !== 3) return null

  const book = getBibleBook(parts[0])
  if (!book) return null

  const chapter = Number.parseInt(parts[1] ?? '', 10)
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) return null

  let verse: number | null = null
  if (parts.length === 3) {
    const parsedVerse = Number.parseInt(parts[2] ?? '', 10)
    if (!Number.isInteger(parsedVerse) || parsedVerse < 1) return null
    verse = parsedVerse
  }

  const normalizedKey = makeBookmarkKey(book.bookId, chapter, verse)
  const bookIndex = BOOK_INDEX_BY_ID.get(book.bookId) ?? Number.MAX_SAFE_INTEGER
  const reference =
    verse !== null ? `${book.name} ${chapter}:${verse}` : `${book.name} ${chapter}`

  return {
    key: normalizedKey,
    bookId: book.bookId,
    book,
    chapter,
    verse,
    reference,
    createdAt,
    canonicalOrder: bookIndex * 1_000_000 + chapter * 1_000 + (verse ?? 0),
  }
}

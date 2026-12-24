import { BIBLE_BOOKS, getBibleBook } from '@/features/bible/data/bibleBooks'

export type HighlightColorKey =
  | 'amber'
  | 'coral'
  | 'rose'
  | 'violet'
  | 'sky'
  | 'teal'
  | 'sage'

export type ResolvedHighlightColor = 'default' | HighlightColorKey

export interface HighlightColorOption {
  key: HighlightColorKey
  label: string
  swatchClassName: string
  checkClassName: string
}

export const HIGHLIGHT_COLOR_OPTIONS: readonly HighlightColorOption[] = [
  {
    key: 'amber',
    label: 'Yellow',
    swatchClassName: 'bg-yellow-400 dark:bg-yellow-400',
    checkClassName: 'text-stone-900',
  },
  {
    key: 'coral',
    label: 'Orange',
    swatchClassName: 'bg-orange-500 dark:bg-orange-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
  {
    key: 'rose',
    label: 'Rose',
    swatchClassName: 'bg-pink-500 dark:bg-pink-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
  {
    key: 'violet',
    label: 'Purple',
    swatchClassName: 'bg-purple-500 dark:bg-purple-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
  {
    key: 'sky',
    label: 'Blue',
    swatchClassName: 'bg-blue-500 dark:bg-blue-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
  {
    key: 'teal',
    label: 'Cyan',
    swatchClassName: 'bg-cyan-500 dark:bg-cyan-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
  {
    key: 'sage',
    label: 'Green',
    swatchClassName: 'bg-green-500 dark:bg-green-400',
    checkClassName: 'text-white dark:text-stone-950',
  },
]

const VALID_COLOR_KEYS = new Set<string>(HIGHLIGHT_COLOR_OPTIONS.map((o) => o.key))

export function isHighlightColorKey(val: unknown): val is HighlightColorKey {
  return typeof val === 'string' && VALID_COLOR_KEYS.has(val)
}

export function getHighlightSwatchClass(color: ResolvedHighlightColor): string {
  if (color === 'default') return 'bg-primary'
  return (
    HIGHLIGHT_COLOR_OPTIONS.find((o) => o.key === color)?.swatchClassName ?? 'bg-primary'
  )
}

export interface HighlightCategory {
  id: string
  name: string
  color: HighlightColorKey
}

export interface BibleHighlightRecord {
  /** Category ID, or null for the default theme highlight. */
  categoryId: string | null
  /** Epoch milliseconds when the highlight was created/updated. */
  updatedAt: number
}

export interface ParsedBibleHighlightKey {
  key: string
  bookId: string
  chapter: number
  verse: number
}

export interface GroupedBibleHighlight {
  id: string
  bookId: string
  bookName: string
  chapter: number
  startVerse: number
  endVerse: number
  reference: string
  categoryId: string | null
  updatedAt: number
  canonicalOrder: number
  keys: string[]
}

const BOOK_INDEX_BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.bookId, index]))

/** Creates a normalized Bible verse highlight key: `BOOKID:CHAPTER:VERSE` (e.g. `JHN:3:16`). */
export function makeBibleHighlightKey(bookId: string, chapter: number, verse: number): string {
  return `${bookId.trim().toUpperCase()}:${chapter}:${verse}`
}

export function parseBibleHighlightKey(key: string): ParsedBibleHighlightKey | null {
  const parts = key.split(':')
  if (parts.length !== 3) return null
  const book = getBibleBook(parts[0])
  if (!book) return null
  const chapter = Number.parseInt(parts[1] ?? '', 10)
  const verse = Number.parseInt(parts[2] ?? '', 10)
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) return null
  if (!Number.isInteger(verse) || verse < 1) return null
  return {
    key: makeBibleHighlightKey(book.bookId, chapter, verse),
    bookId: book.bookId,
    chapter,
    verse,
  }
}

/**
 * Groups consecutive Bible verse highlights that share the same book, chapter, and category
 * into clean verse ranges (e.g. John 3:16–18).
 */
export function groupBibleHighlights(
  records: Record<string, BibleHighlightRecord>,
  validCategoryIds: ReadonlySet<string>,
): GroupedBibleHighlight[] {
  interface ParsedItem {
    parsed: ParsedBibleHighlightKey
    categoryId: string | null
    updatedAt: number
    canonicalOrder: number
  }

  const items: ParsedItem[] = []
  for (const [rawKey, rec] of Object.entries(records)) {
    const parsed = parseBibleHighlightKey(rawKey)
    if (!parsed) continue
    const bookIndex = BOOK_INDEX_BY_ID.get(parsed.bookId) ?? Number.MAX_SAFE_INTEGER
    const resolvedCategory =
      rec.categoryId && validCategoryIds.has(rec.categoryId) ? rec.categoryId : null
    items.push({
      parsed,
      categoryId: resolvedCategory,
      updatedAt: rec.updatedAt,
      canonicalOrder: bookIndex * 1_000_000 + parsed.chapter * 1_000 + parsed.verse,
    })
  }

  items.sort((a, b) => a.canonicalOrder - b.canonicalOrder)

  const groups: GroupedBibleHighlight[] = []
  for (const item of items) {
    const book = getBibleBook(item.parsed.bookId)
    if (!book) continue
    const prev = groups[groups.length - 1]
    const canMerge =
      prev !== undefined &&
      prev.bookId === item.parsed.bookId &&
      prev.chapter === item.parsed.chapter &&
      prev.categoryId === item.categoryId &&
      item.parsed.verse === prev.endVerse + 1

    if (canMerge) {
      prev.endVerse = item.parsed.verse
      prev.reference = `${prev.bookName} ${prev.chapter}:${prev.startVerse}–${prev.endVerse}`
      prev.updatedAt = Math.max(prev.updatedAt, item.updatedAt)
      prev.keys.push(item.parsed.key)
    } else {
      groups.push({
        id: `${item.parsed.key}:${item.categoryId ?? 'default'}`,
        bookId: item.parsed.bookId,
        bookName: book.name,
        chapter: item.parsed.chapter,
        startVerse: item.parsed.verse,
        endVerse: item.parsed.verse,
        reference: `${book.name} ${item.parsed.chapter}:${item.parsed.verse}`,
        categoryId: item.categoryId,
        updatedAt: item.updatedAt,
        canonicalOrder: item.canonicalOrder,
        keys: [item.parsed.key],
      })
    }
  }

  return groups
}

export type SelectionHighlightStatus =
  | { kind: 'none' }
  | { kind: 'mixed' }
  | { kind: 'default' }
  | { kind: 'category'; categoryId: string }

/** Determines whether a set of selected Bible highlight keys shares a highlight state. */
export function resolveBibleSelectionHighlightState(
  keys: readonly string[],
  bibleHighlights: Record<string, BibleHighlightRecord>,
  validCategoryIds: ReadonlySet<string>,
): SelectionHighlightStatus {
  if (keys.length === 0) return { kind: 'none' }

  let highlightedCount = 0
  let sharedCategory: string | null | undefined

  for (const key of keys) {
    const rec = bibleHighlights[key]
    if (!rec) continue
    highlightedCount += 1
    const catId = rec.categoryId && validCategoryIds.has(rec.categoryId) ? rec.categoryId : null
    if (sharedCategory === undefined) {
      sharedCategory = catId
    } else if (sharedCategory !== catId) {
      return { kind: 'mixed' }
    }
  }

  if (highlightedCount === 0) return { kind: 'none' }
  if (highlightedCount < keys.length) return { kind: 'mixed' }
  return sharedCategory ? { kind: 'category', categoryId: sharedCategory } : { kind: 'default' }
}

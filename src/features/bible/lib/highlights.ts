import { BIBLE_BOOKS, getBibleBook } from '@/features/bible/data/bibleBooks'

export interface HighlightTag {
  id: string
  name: string
}

export interface BibleHighlightRecord {
  /** Sorted unique tag IDs applied to this verse (empty when untagged). */
  tagIds: string[]
  /** Epoch milliseconds when the highlight was created. */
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
  tagIds: string[]
  updatedAt: number
  canonicalOrder: number
  keys: string[]
}

const BOOK_INDEX_BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.bookId, index]))

export function normalizeTagIds(
  tagIds: readonly string[],
  validTagIds?: ReadonlySet<string>,
): string[] {
  const unique = new Set<string>()
  for (const raw of tagIds) {
    const clean = raw.trim()
    if (!clean) continue
    if (validTagIds && !validTagIds.has(clean)) continue
    unique.add(clean)
  }
  return Array.from(unique).sort()
}

function sameTagList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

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
 * Groups consecutive Bible verse highlights that share the same book, chapter, and tag set
 * into clean verse ranges (e.g. John 3:16–18).
 */
export function groupBibleHighlights(
  records: Record<string, BibleHighlightRecord>,
  validTagIds: ReadonlySet<string>,
): GroupedBibleHighlight[] {
  interface ParsedItem {
    parsed: ParsedBibleHighlightKey
    tagIds: string[]
    updatedAt: number
    canonicalOrder: number
  }

  const items: ParsedItem[] = []
  for (const [rawKey, rec] of Object.entries(records)) {
    const parsed = parseBibleHighlightKey(rawKey)
    if (!parsed) continue
    const bookIndex = BOOK_INDEX_BY_ID.get(parsed.bookId) ?? Number.MAX_SAFE_INTEGER
    items.push({
      parsed,
      tagIds: normalizeTagIds(rec.tagIds, validTagIds),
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
      sameTagList(prev.tagIds, item.tagIds) &&
      item.parsed.verse === prev.endVerse + 1

    if (canMerge) {
      prev.endVerse = item.parsed.verse
      prev.reference = `${prev.bookName} ${prev.chapter}:${prev.startVerse}–${prev.endVerse}`
      prev.updatedAt = Math.max(prev.updatedAt, item.updatedAt)
      prev.keys.push(item.parsed.key)
    } else {
      groups.push({
        id: `${item.parsed.key}:${item.tagIds.join(',') || 'untagged'}`,
        bookId: item.parsed.bookId,
        bookName: book.name,
        chapter: item.parsed.chapter,
        startVerse: item.parsed.verse,
        endVerse: item.parsed.verse,
        reference: `${book.name} ${item.parsed.chapter}:${item.parsed.verse}`,
        tagIds: item.tagIds,
        updatedAt: item.updatedAt,
        canonicalOrder: item.canonicalOrder,
        keys: [item.parsed.key],
      })
    }
  }

  return groups
}

export interface SelectionHighlightSummary {
  /** Whether none, some, or all selected verses are highlighted. */
  highlightState: 'none' | 'partial' | 'all'
  /** Tag IDs applied to ALL selected verses. */
  activeTagIds: Set<string>
}

/** Summarizes the highlight and tag state for a set of selected Bible verse keys. */
export function resolveBibleSelectionHighlightSummary(
  keys: readonly string[],
  bibleHighlights: Record<string, BibleHighlightRecord>,
  validTagIds: ReadonlySet<string>,
): SelectionHighlightSummary {
  if (keys.length === 0) {
    return { highlightState: 'none', activeTagIds: new Set() }
  }

  let highlightedCount = 0
  const tagCounts = new Map<string, number>()

  for (const key of keys) {
    const rec = bibleHighlights[key]
    if (!rec) continue
    highlightedCount += 1
    for (const tagId of rec.tagIds) {
      if (!validTagIds.has(tagId)) continue
      tagCounts.set(tagId, (tagCounts.get(tagId) ?? 0) + 1)
    }
  }

  const highlightState =
    highlightedCount === 0
      ? 'none'
      : highlightedCount === keys.length
        ? 'all'
        : 'partial'

  const activeTagIds = new Set<string>()
  if (highlightedCount === keys.length) {
    for (const [tagId, count] of tagCounts) {
      if (count === keys.length) {
        activeTagIds.add(tagId)
      }
    }
  }

  return { highlightState, activeTagIds }
}

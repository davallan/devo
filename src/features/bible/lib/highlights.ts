import { BIBLE_BOOKS, getBibleBook } from '@/features/bible/data/bibleBooks'

export type HighlightColorKey =
  | 'amber'
  | 'sage'
  | 'sky'
  | 'rose'
  | 'violet'
  | 'coral'
  | 'teal'

export type ResolvedHighlightColor = 'default' | HighlightColorKey

export interface HighlightColorOption {
  key: HighlightColorKey
  label: string
  swatchClassName: string
}

export const HIGHLIGHT_COLOR_OPTIONS: readonly HighlightColorOption[] = [
  { key: 'amber', label: 'Gold', swatchClassName: 'bg-amber-400 dark:bg-amber-400/90' },
  { key: 'sage', label: 'Green', swatchClassName: 'bg-emerald-400 dark:bg-emerald-400/90' },
  { key: 'sky', label: 'Blue', swatchClassName: 'bg-sky-400 dark:bg-sky-400/90' },
  { key: 'rose', label: 'Rose', swatchClassName: 'bg-rose-400 dark:bg-rose-400/90' },
  { key: 'violet', label: 'Lavender', swatchClassName: 'bg-violet-400 dark:bg-violet-400/90' },
  { key: 'coral', label: 'Coral', swatchClassName: 'bg-orange-400 dark:bg-orange-400/90' },
  { key: 'teal', label: 'Teal', swatchClassName: 'bg-teal-400 dark:bg-teal-400/90' },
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

export interface ParsedDevoHighlightKey {
  key: string
  monthDay: string
  month: number
  day: number
  time: 'am' | 'pm'
  sentenceIndex: number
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

export interface GroupedDevotionalHighlight {
  id: string
  monthDay: string
  month: number
  day: number
  time: 'am' | 'pm'
  sentenceIndices: number[]
  label: string
  updatedAt: number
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

/** Creates a normalized Spurgeon devotional sentence key: `MM-DD:am|pm:INDEX`. */
export function makeDevoHighlightKey(
  monthDayOrDateKey: string,
  time: 'am' | 'pm',
  sentenceIndex: number,
): string {
  const monthDay =
    monthDayOrDateKey.length === 10 && monthDayOrDateKey[4] === '-'
      ? monthDayOrDateKey.slice(5, 10)
      : monthDayOrDateKey
  return `${monthDay}:${time}:${sentenceIndex}`
}

export function parseDevoHighlightKey(key: string): ParsedDevoHighlightKey | null {
  const parts = key.split(':')
  if (parts.length !== 3) return null
  const [monthDay, rawTime, rawIdx] = parts
  if (!monthDay || !/^\d{2}-\d{2}$/.test(monthDay)) return null
  if (rawTime !== 'am' && rawTime !== 'pm') return null
  const month = Number.parseInt(monthDay.slice(0, 2), 10)
  const day = Number.parseInt(monthDay.slice(3, 5), 10)
  const sentenceIndex = Number.parseInt(rawIdx ?? '', 10)
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31 ||
    !Number.isInteger(sentenceIndex) ||
    sentenceIndex < 0
  ) {
    return null
  }
  return {
    key: `${monthDay}:${rawTime}:${sentenceIndex}`,
    monthDay,
    month,
    day,
    time: rawTime,
    sentenceIndex,
  }
}

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

export function formatDevoMonthDayLabel(month: number, day: number, time: 'am' | 'pm'): string {
  const monthLabel = MONTH_ABBR[month - 1] ?? String(month)
  return `Morning & Evening · ${monthLabel} ${day} (${time === 'am' ? 'Morning' : 'Evening'})`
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

/**
 * Groups consecutive Spurgeon devotional sentence highlights within the same reading
 * into clean highlight entries.
 */
export function groupDevotionalHighlights(
  records: Record<string, number>,
): GroupedDevotionalHighlight[] {
  const items: Array<{ parsed: ParsedDevoHighlightKey; updatedAt: number }> = []
  for (const [rawKey, updatedAt] of Object.entries(records)) {
    const parsed = parseDevoHighlightKey(rawKey)
    if (!parsed) continue
    items.push({ parsed, updatedAt })
  }

  items.sort((a, b) => {
    if (a.parsed.month !== b.parsed.month) return a.parsed.month - b.parsed.month
    if (a.parsed.day !== b.parsed.day) return a.parsed.day - b.parsed.day
    if (a.parsed.time !== b.parsed.time) return a.parsed.time === 'am' ? -1 : 1
    return a.parsed.sentenceIndex - b.parsed.sentenceIndex
  })

  const groups: GroupedDevotionalHighlight[] = []
  for (const item of items) {
    const prev = groups[groups.length - 1]
    const lastIdx = prev ? prev.sentenceIndices[prev.sentenceIndices.length - 1] : undefined
    const canMerge =
      prev !== undefined &&
      prev.monthDay === item.parsed.monthDay &&
      prev.time === item.parsed.time &&
      lastIdx !== undefined &&
      item.parsed.sentenceIndex === lastIdx + 1

    if (canMerge) {
      prev.sentenceIndices.push(item.parsed.sentenceIndex)
      prev.updatedAt = Math.max(prev.updatedAt, item.updatedAt)
      prev.keys.push(item.parsed.key)
    } else {
      groups.push({
        id: item.parsed.key,
        monthDay: item.parsed.monthDay,
        month: item.parsed.month,
        day: item.parsed.day,
        time: item.parsed.time,
        sentenceIndices: [item.parsed.sentenceIndex],
        label: formatDevoMonthDayLabel(item.parsed.month, item.parsed.day, item.parsed.time),
        updatedAt: item.updatedAt,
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

/** Determines whether a set of selected devotional sentence keys shares a highlight state. */
export function resolveDevoSelectionHighlightState(
  keys: readonly string[],
  devoHighlightSet: ReadonlySet<string>,
): SelectionHighlightStatus {
  if (keys.length === 0) return { kind: 'none' }
  let count = 0
  for (const key of keys) {
    if (devoHighlightSet.has(key)) count += 1
  }
  if (count === 0) return { kind: 'none' }
  if (count === keys.length) return { kind: 'default' }
  return { kind: 'mixed' }
}

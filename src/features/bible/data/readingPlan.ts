import {
  BIBLE_BOOKS,
  type BibleBook,
  getBibleBook,
  NT_BOOKS,
  OT_BOOKS,
} from '@/features/bible/data/bibleBooks'
import { getTodayDateKey, isValidDateKey, parseDateKey } from '@/lib/date'

export type ReadingPlanMode = 'default' | 'custom'
export type CustomPlanOrderMode = 'consecutive' | 'parallel'

export const MIN_CUSTOM_CHAPTERS_PER_DAY = 1
export const MAX_CUSTOM_CHAPTERS_PER_DAY = 20

export interface CustomReadingPlan {
  bookIds: string[]
  chaptersPerDay: number
  orderMode: CustomPlanOrderMode
  startDate: string
}

export interface DailyTracksConfig {
  showOt: boolean
  showWisdom: boolean
  showNt: boolean
  readingPlanMode?: ReadingPlanMode
  customReadingPlan?: CustomReadingPlan | null
}

const OT_MAIN_BOOKS = OT_BOOKS.filter((b) => b.bookId !== 'PSA' && b.bookId !== 'PRO')
const WISDOM_BOOKS = OT_BOOKS.filter((b) => b.bookId === 'PSA' || b.bookId === 'PRO')

export interface ChapterRef {
  book: string
  bookId: string
  chapter: number
}

function expandBooks(books: readonly BibleBook[]): ChapterRef[] {
  const list: ChapterRef[] = []
  for (const b of books) {
    for (let c = 1; c <= b.chapters; c++) {
      list.push({ book: b.name, bookId: b.bookId, chapter: c })
    }
  }
  return list
}

function formatRange(refs: ChapterRef[]): string {
  if (refs.length === 0) return ''
  const groups: string[] = []
  let start = refs[0]
  let prev = refs[0]

  for (let i = 1; i < refs.length; i++) {
    const curr = refs[i]
    if (curr.book === prev.book && curr.chapter === prev.chapter + 1) {
      prev = curr
    } else {
      groups.push(
        start.chapter === prev.chapter
          ? `${start.book} ${start.chapter}`
          : `${start.book} ${start.chapter}-${prev.chapter}`,
      )
      start = curr
      prev = curr
    }
  }
  groups.push(
    start.chapter === prev.chapter
      ? `${start.book} ${start.chapter}`
      : `${start.book} ${start.chapter}-${prev.chapter}`,
  )
  return groups.join('; ')
}

interface DistributedReading {
  reference: string
  chapters: ChapterRef[]
}

function distributeOverYear(chapters: ChapterRef[], totalDays = 365): DistributedReading[] {
  if (chapters.length < totalDays) {
    return Array.from({ length: totalDays }, (_, index) => {
      const slice = [chapters[index % chapters.length]]
      return {
        reference: formatRange(slice),
        chapters: slice,
      }
    })
  }

  const schedule: DistributedReading[] = []
  let prevEnd = 0
  for (let day = 1; day <= totalDays; day++) {
    const nextEnd = Math.round((day * chapters.length) / totalDays)
    const slice = chapters.slice(prevEnd, nextEnd)
    prevEnd = nextEnd
    schedule.push({
      reference: formatRange(slice),
      chapters: slice,
    })
  }
  return schedule
}

const otStream = distributeOverYear(expandBooks(OT_MAIN_BOOKS), 365)
const wisdomStream = distributeOverYear(expandBooks(WISDOM_BOOKS), 365)
const ntStream = distributeOverYear(expandBooks(NT_BOOKS), 365)

export interface DailyPassage {
  id: string
  label: string
  reference: string
  chapters?: ChapterRef[]
}

export interface DailyReading {
  dayOfYear: number
  passages: DailyPassage[]
}

function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0)
  const diff =
    date.getTime() -
    start.getTime() +
    (start.getTimezoneOffset() - date.getTimezoneOffset()) * 60 * 1000
  const oneDay = 1000 * 60 * 60 * 24
  return Math.min(365, Math.max(1, Math.floor(diff / oneDay)))
}

function diffCalendarDays(fromDate: Date, toDate: Date): number {
  const fromUtc = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())
  const toUtc = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate())
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24))
}

function positiveMod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus
}

/** Clamps chapters per day to the supported custom plan range. */
export function clampCustomChaptersPerDay(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val)
  if (!Number.isFinite(n)) return MIN_CUSTOM_CHAPTERS_PER_DAY
  return Math.min(MAX_CUSTOM_CHAPTERS_PER_DAY, Math.max(MIN_CUSTOM_CHAPTERS_PER_DAY, Math.trunc(n)))
}

/** Validates and normalizes an unknown custom reading plan payload, returning null if empty/invalid. */
export function normalizeCustomReadingPlan(raw: unknown): CustomReadingPlan | null {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Partial<CustomReadingPlan>
  if (!Array.isArray(candidate.bookIds)) return null

  const seen = new Set<string>()
  const bookIds: string[] = []
  for (const rawId of candidate.bookIds) {
    if (typeof rawId !== 'string') continue
    const book = getBibleBook(rawId)
    if (book && !seen.has(book.bookId)) {
      seen.add(book.bookId)
      bookIds.push(book.bookId)
    }
  }
  if (bookIds.length === 0) return null

  const orderMode: CustomPlanOrderMode =
    candidate.orderMode === 'parallel' ? 'parallel' : 'consecutive'
  const startDate = isValidDateKey(candidate.startDate) ? candidate.startDate : getTodayDateKey()

  return {
    bookIds,
    chaptersPerDay: clampCustomChaptersPerDay(candidate.chaptersPerDay),
    orderMode,
    startDate,
  }
}

/** Resolves valid canonical BibleBook entries for a custom reading plan in the user's chosen order. */
export function getCustomPlanBooks(bookIds: readonly string[]): BibleBook[] {
  const books: BibleBook[] = []
  const seen = new Set<string>()
  for (const id of bookIds) {
    const book = getBibleBook(id)
    if (book && !seen.has(book.bookId)) {
      seen.add(book.bookId)
      books.push(book)
    }
  }
  return books
}

/** Sorts a list of BSB bookIds into canonical Bible order. */
export function sortBookIdsCanonically(bookIds: readonly string[]): string[] {
  const selected = new Set(bookIds.map((id) => id.trim().toUpperCase()))
  return BIBLE_BOOKS.filter((book) => selected.has(book.bookId)).map((book) => book.bookId)
}

export interface CustomPlanStats {
  books: BibleBook[]
  totalChapters: number
  totalDays: number
  dailyChapters: number
}

/** Computes aggregate chapter count, daily pace, and cycle length for a custom reading plan. */
export function getCustomPlanStats(plan: CustomReadingPlan): CustomPlanStats {
  const books = getCustomPlanBooks(plan.bookIds)
  const chaptersPerDay = clampCustomChaptersPerDay(plan.chaptersPerDay)
  const totalChapters = books.reduce((sum, book) => sum + book.chapters, 0)

  if (books.length === 0) {
    return { books: [], totalChapters: 0, totalDays: 0, dailyChapters: 0 }
  }

  if (plan.orderMode === 'parallel' && books.length > 1) {
    const totalDays = Math.max(...books.map((book) => Math.ceil(book.chapters / chaptersPerDay)))
    const dailyChapters = books.reduce(
      (sum, book) => sum + Math.min(chaptersPerDay, book.chapters),
      0,
    )
    return { books, totalChapters, totalDays, dailyChapters }
  }

  const totalDays = Math.ceil(totalChapters / chaptersPerDay)
  const dailyChapters = Math.min(chaptersPerDay, totalChapters)
  return { books, totalChapters, totalDays, dailyChapters }
}

/** Formats a concise human-readable summary of selected books (e.g. "Matthew, Acts & Romans"). */
export function formatCustomPlanBooksSummary(books: readonly BibleBook[], maxListed = 3): string {
  if (books.length === 0) return 'No books selected'
  if (books.length === 1) return books[0].name
  if (books.length === 2) return `${books[0].name} & ${books[1].name}`
  if (books.length <= maxListed) {
    return `${books
      .slice(0, -1)
      .map((b) => b.name)
      .join(', ')} & ${books[books.length - 1].name}`
  }
  const head = books
    .slice(0, maxListed)
    .map((b) => b.name)
    .join(', ')
  return `${head} + ${books.length - maxListed} more`
}

/** Extracts the reading-schedule fields needed by getDailyReading and cache builders. */
export function buildDailyTracksConfig(
  settings: Pick<
    DailyTracksConfig,
    'showOt' | 'showWisdom' | 'showNt' | 'readingPlanMode' | 'customReadingPlan'
  >,
): DailyTracksConfig {
  return {
    showOt: settings.showOt,
    showWisdom: settings.showWisdom,
    showNt: settings.showNt,
    readingPlanMode: settings.readingPlanMode,
    customReadingPlan: settings.customReadingPlan,
  }
}

function getCustomDailyPassages(date: Date, plan: CustomReadingPlan): DailyPassage[] {
  const books = getCustomPlanBooks(plan.bookIds)
  if (books.length === 0) return []

  const chaptersPerDay = clampCustomChaptersPerDay(plan.chaptersPerDay)
  const startDate = parseDateKey(plan.startDate)
  const dayOffset = diffCalendarDays(startDate, date)

  if (plan.orderMode === 'parallel' && books.length > 1) {
    return books.map((book) => {
      const bookChapters = expandBooks([book])
      const bookDays = Math.ceil(bookChapters.length / chaptersPerDay)
      const dayIdx = positiveMod(dayOffset, bookDays)
      const startIdx = dayIdx * chaptersPerDay
      const slice = bookChapters.slice(startIdx, startIdx + chaptersPerDay)
      return {
        id: `custom-${book.bookId.toLowerCase()}`,
        label: `Day ${dayIdx + 1} of ${bookDays}`,
        reference: formatRange(slice),
        chapters: slice,
      }
    })
  }

  const allChapters = expandBooks(books)
  const totalDays = Math.ceil(allChapters.length / chaptersPerDay)
  const dayIdx = positiveMod(dayOffset, totalDays)
  const startIdx = dayIdx * chaptersPerDay
  const slice = allChapters.slice(startIdx, startIdx + chaptersPerDay)

  return [
    {
      id: 'custom-plan',
      label: `Day ${dayIdx + 1} of ${totalDays}`,
      reference: formatRange(slice),
      chapters: slice,
    },
  ]
}

export function getDailyReading(
  date: Date,
  tracks: DailyTracksConfig = { showOt: true, showWisdom: true, showNt: true },
): DailyReading {
  const day = getDayOfYear(date)

  if (tracks.readingPlanMode === 'custom' && tracks.customReadingPlan) {
    const normalizedPlan = normalizeCustomReadingPlan(tracks.customReadingPlan)
    if (normalizedPlan) {
      return {
        dayOfYear: day,
        passages: getCustomDailyPassages(date, normalizedPlan),
      }
    }
  }

  const idx = day - 1
  const passages: DailyPassage[] = []
  if (tracks.showOt) {
    passages.push({
      id: 'ot',
      label: 'Old Testament',
      reference: otStream[idx].reference,
      chapters: otStream[idx].chapters,
    })
  }
  if (tracks.showWisdom) {
    passages.push({
      id: 'wisdom',
      label: 'Psalms & Proverbs',
      reference: wisdomStream[idx].reference,
      chapters: wisdomStream[idx].chapters,
    })
  }
  if (tracks.showNt) {
    passages.push({
      id: 'nt',
      label: 'New Testament',
      reference: ntStream[idx].reference,
      chapters: ntStream[idx].chapters,
    })
  }

  return {
    dayOfYear: day,
    passages,
  }
}

import type { CustomReadingPlan } from '@/contexts/preferences-context'
import { type BibleBook, getBibleBook, NT_BOOKS, OT_BOOKS } from '@/features/bible/data/bibleBooks'
import { isValidDateKey, parseDateKey } from '@/lib/date'

export interface DailyTracksConfig {
  showOt: boolean
  showWisdom: boolean
  showNt: boolean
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

function diffCalendarDays(target: Date, start: Date): number {
  const utcTarget = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const utcStart = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  return Math.round((utcTarget - utcStart) / (1000 * 60 * 60 * 24))
}

export interface CustomPlanDayStatus {
  book: BibleBook
  /** 1-based chapter scheduled for `date`, or `null` when before start or after completion. */
  chapter: number | null
  state: 'upcoming' | 'active' | 'completed'
}

/** Resolves the chapter-by-chapter status of a single-book custom reading plan on `date`. */
export function getCustomPlanStatus(
  plan: CustomReadingPlan,
  date: Date,
): CustomPlanDayStatus | null {
  const book = getBibleBook(plan.bookId)
  if (!book || !isValidDateKey(plan.startDateKey)) return null

  const dayOffset = diffCalendarDays(date, parseDateKey(plan.startDateKey))
  if (dayOffset < 0) {
    return { book, chapter: null, state: 'upcoming' }
  }
  if (dayOffset >= book.chapters) {
    return { book, chapter: null, state: 'completed' }
  }
  return { book, chapter: dayOffset + 1, state: 'active' }
}

export function getDailyReading(
  date: Date,
  tracks: DailyTracksConfig = { showOt: true, showWisdom: true, showNt: true },
): DailyReading {
  const day = getDayOfYear(date)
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
  if (tracks.customReadingPlan) {
    const status = getCustomPlanStatus(tracks.customReadingPlan, date)
    if (status?.state === 'active' && status.chapter !== null) {
      passages.push({
        id: `custom:${status.book.bookId}`,
        label: 'Custom Plan',
        reference: `${status.book.name} ${status.chapter}`,
        chapters: [
          {
            book: status.book.name,
            bookId: status.book.bookId,
            chapter: status.chapter,
          },
        ],
      })
    }
  }

  return {
    dayOfYear: day,
    passages,
  }
}

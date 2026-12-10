import { getBcpDailyReadings } from '@/features/bible/data/bcpLectionary'

export interface ReadingPlan {
  id: 'bible-year' | 'nt-psalms' | 'bcp-daily-office'
  name: string
  description: string
}

export const READING_PLANS: ReadingPlan[] = [
  {
    id: 'bible-year',
    name: 'Bible in a Year',
    description: 'Old Testament, Psalms & Proverbs, and New Testament daily (365 days)',
  },
  {
    id: 'nt-psalms',
    name: 'New Testament & Psalms',
    description: 'A lighter daily pace through the New Testament and Psalms (365 days)',
  },
  {
    id: 'bcp-daily-office',
    name: 'Book of Common Prayer (1979)',
    description: 'Daily Office Psalms and Lessons aligned with Advent, Easter, and Holy Days',
  },
]

interface BookSpec {
  name: string
  chapters: number
}

const OT_MAIN_BOOKS: BookSpec[] = [
  { name: 'Genesis', chapters: 50 },
  { name: 'Exodus', chapters: 40 },
  { name: 'Leviticus', chapters: 27 },
  { name: 'Numbers', chapters: 36 },
  { name: 'Deuteronomy', chapters: 34 },
  { name: 'Joshua', chapters: 24 },
  { name: 'Judges', chapters: 21 },
  { name: 'Ruth', chapters: 4 },
  { name: '1 Samuel', chapters: 31 },
  { name: '2 Samuel', chapters: 24 },
  { name: '1 Kings', chapters: 22 },
  { name: '2 Kings', chapters: 25 },
  { name: '1 Chronicles', chapters: 29 },
  { name: '2 Chronicles', chapters: 36 },
  { name: 'Ezra', chapters: 10 },
  { name: 'Nehemiah', chapters: 13 },
  { name: 'Esther', chapters: 10 },
  { name: 'Job', chapters: 42 },
  { name: 'Ecclesiastes', chapters: 12 },
  { name: 'Song of Solomon', chapters: 8 },
  { name: 'Isaiah', chapters: 66 },
  { name: 'Jeremiah', chapters: 52 },
  { name: 'Lamentations', chapters: 5 },
  { name: 'Ezekiel', chapters: 48 },
  { name: 'Daniel', chapters: 12 },
  { name: 'Hosea', chapters: 14 },
  { name: 'Joel', chapters: 3 },
  { name: 'Amos', chapters: 9 },
  { name: 'Obadiah', chapters: 1 },
  { name: 'Jonah', chapters: 4 },
  { name: 'Micah', chapters: 7 },
  { name: 'Nahum', chapters: 3 },
  { name: 'Habakkuk', chapters: 3 },
  { name: 'Zephaniah', chapters: 3 },
  { name: 'Haggai', chapters: 2 },
  { name: 'Zechariah', chapters: 14 },
  { name: 'Malachi', chapters: 4 },
]

const WISDOM_BOOKS: BookSpec[] = [
  { name: 'Psalms', chapters: 150 },
  { name: 'Proverbs', chapters: 31 },
]

const NT_BOOKS: BookSpec[] = [
  { name: 'Matthew', chapters: 28 },
  { name: 'Mark', chapters: 16 },
  { name: 'Luke', chapters: 24 },
  { name: 'John', chapters: 21 },
  { name: 'Acts', chapters: 28 },
  { name: 'Romans', chapters: 16 },
  { name: '1 Corinthians', chapters: 16 },
  { name: '2 Corinthians', chapters: 13 },
  { name: 'Galatians', chapters: 6 },
  { name: 'Ephesians', chapters: 6 },
  { name: 'Philippians', chapters: 4 },
  { name: 'Colossians', chapters: 4 },
  { name: '1 Thessalonians', chapters: 5 },
  { name: '2 Thessalonians', chapters: 3 },
  { name: '1 Timothy', chapters: 6 },
  { name: '2 Timothy', chapters: 4 },
  { name: 'Titus', chapters: 3 },
  { name: 'Philemon', chapters: 1 },
  { name: 'Hebrews', chapters: 13 },
  { name: 'James', chapters: 5 },
  { name: '1 Peter', chapters: 5 },
  { name: '2 Peter', chapters: 3 },
  { name: '1 John', chapters: 5 },
  { name: '2 John', chapters: 1 },
  { name: '3 John', chapters: 1 },
  { name: 'Jude', chapters: 1 },
  { name: 'Revelation', chapters: 22 },
]

interface ChapterRef {
  book: string
  chapter: number
}

function expandBooks(books: BookSpec[]): ChapterRef[] {
  const list: ChapterRef[] = []
  for (const b of books) {
    for (let c = 1; c <= b.chapters; c++) {
      list.push({ book: b.name, chapter: c })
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

function distributeOverYear(chapters: ChapterRef[], totalDays = 365): string[] {
  const schedule: string[] = []
  let prevEnd = 0
  for (let day = 1; day <= totalDays; day++) {
    const nextEnd = Math.round((day * chapters.length) / totalDays)
    const slice = chapters.slice(prevEnd, nextEnd)
    prevEnd = nextEnd
    if (slice.length > 0) {
      schedule.push(formatRange(slice))
    } else {
      // Fallback for streams with fewer than 365 chapters (e.g. NT has 260, Wisdom has 181)
      const wrappedIndex = (day - 1) % chapters.length
      schedule.push(formatRange([chapters[wrappedIndex]]))
    }
  }
  return schedule
}

const otStream = distributeOverYear(expandBooks(OT_MAIN_BOOKS), 365)
const wisdomStream = distributeOverYear(expandBooks(WISDOM_BOOKS), 365)
const ntStream = distributeOverYear(expandBooks(NT_BOOKS), 365)

export interface DailyReading {
  dayOfYear: number
  subtitle?: string
  passages: {
    id: string
    label: string
    reference: string
  }[]
}

export function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0)
  const diff =
    date.getTime() -
    start.getTime() +
    (start.getTimezoneOffset() - date.getTimezoneOffset()) * 60 * 1000
  const oneDay = 1000 * 60 * 60 * 24
  return Math.min(365, Math.max(1, Math.floor(diff / oneDay)))
}

export function getDailyReading(date: Date, planId: ReadingPlan['id'] = 'bible-year'): DailyReading {
  const day = getDayOfYear(date)
  const idx = day - 1

  if (planId === 'bcp-daily-office') {
    const bcp = getBcpDailyReadings(date)
    const subtitle =
      bcp.title ||
      (bcp.info.week ? `${bcp.info.season} · ${bcp.info.week}` : bcp.info.season)
    return {
      dayOfYear: day,
      subtitle,
      passages: bcp.passages,
    }
  }

  if (planId === 'nt-psalms') {
    return {
      dayOfYear: day,
      passages: [
        { id: 'nt', label: 'New Testament', reference: ntStream[idx] },
        { id: 'wisdom', label: 'Psalms & Proverbs', reference: wisdomStream[idx] },
      ],
    }
  }

  return {
    dayOfYear: day,
    passages: [
      { id: 'ot', label: 'Old Testament', reference: otStream[idx] },
      { id: 'wisdom', label: 'Psalms & Proverbs', reference: wisdomStream[idx] },
      { id: 'nt', label: 'New Testament', reference: ntStream[idx] },
    ],
  }
}

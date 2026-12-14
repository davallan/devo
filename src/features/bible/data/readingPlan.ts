export interface ReadingPlan {
  id: 'bible-year' | 'nt-psalms'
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
    description: 'A lighter daily pace through the New Testament, Psalms, and Proverbs (365 days)',
  },
]

interface BookSpec {
  name: string
  bookId: string
  chapters: number
}

const OT_MAIN_BOOKS: BookSpec[] = [
  { name: 'Genesis', bookId: 'GEN', chapters: 50 },
  { name: 'Exodus', bookId: 'EXO', chapters: 40 },
  { name: 'Leviticus', bookId: 'LEV', chapters: 27 },
  { name: 'Numbers', bookId: 'NUM', chapters: 36 },
  { name: 'Deuteronomy', bookId: 'DEU', chapters: 34 },
  { name: 'Joshua', bookId: 'JOS', chapters: 24 },
  { name: 'Judges', bookId: 'JDG', chapters: 21 },
  { name: 'Ruth', bookId: 'RUT', chapters: 4 },
  { name: '1 Samuel', bookId: '1SA', chapters: 31 },
  { name: '2 Samuel', bookId: '2SA', chapters: 24 },
  { name: '1 Kings', bookId: '1KI', chapters: 22 },
  { name: '2 Kings', bookId: '2KI', chapters: 25 },
  { name: '1 Chronicles', bookId: '1CH', chapters: 29 },
  { name: '2 Chronicles', bookId: '2CH', chapters: 36 },
  { name: 'Ezra', bookId: 'EZR', chapters: 10 },
  { name: 'Nehemiah', bookId: 'NEH', chapters: 13 },
  { name: 'Esther', bookId: 'EST', chapters: 10 },
  { name: 'Job', bookId: 'JOB', chapters: 42 },
  { name: 'Ecclesiastes', bookId: 'ECC', chapters: 12 },
  { name: 'Song of Solomon', bookId: 'SNG', chapters: 8 },
  { name: 'Isaiah', bookId: 'ISA', chapters: 66 },
  { name: 'Jeremiah', bookId: 'JER', chapters: 52 },
  { name: 'Lamentations', bookId: 'LAM', chapters: 5 },
  { name: 'Ezekiel', bookId: 'EZK', chapters: 48 },
  { name: 'Daniel', bookId: 'DAN', chapters: 12 },
  { name: 'Hosea', bookId: 'HOS', chapters: 14 },
  { name: 'Joel', bookId: 'JOL', chapters: 3 },
  { name: 'Amos', bookId: 'AMO', chapters: 9 },
  { name: 'Obadiah', bookId: 'OBA', chapters: 1 },
  { name: 'Jonah', bookId: 'JON', chapters: 4 },
  { name: 'Micah', bookId: 'MIC', chapters: 7 },
  { name: 'Nahum', bookId: 'NAM', chapters: 3 },
  { name: 'Habakkuk', bookId: 'HAB', chapters: 3 },
  { name: 'Zephaniah', bookId: 'ZEP', chapters: 3 },
  { name: 'Haggai', bookId: 'HAG', chapters: 2 },
  { name: 'Zechariah', bookId: 'ZEC', chapters: 14 },
  { name: 'Malachi', bookId: 'MAL', chapters: 4 },
]

const WISDOM_BOOKS: BookSpec[] = [
  { name: 'Psalms', bookId: 'PSA', chapters: 150 },
  { name: 'Proverbs', bookId: 'PRO', chapters: 31 },
]

const NT_BOOKS: BookSpec[] = [
  { name: 'Matthew', bookId: 'MAT', chapters: 28 },
  { name: 'Mark', bookId: 'MRK', chapters: 16 },
  { name: 'Luke', bookId: 'LUK', chapters: 24 },
  { name: 'John', bookId: 'JHN', chapters: 21 },
  { name: 'Acts', bookId: 'ACT', chapters: 28 },
  { name: 'Romans', bookId: 'ROM', chapters: 16 },
  { name: '1 Corinthians', bookId: '1CO', chapters: 16 },
  { name: '2 Corinthians', bookId: '2CO', chapters: 13 },
  { name: 'Galatians', bookId: 'GAL', chapters: 6 },
  { name: 'Ephesians', bookId: 'EPH', chapters: 6 },
  { name: 'Philippians', bookId: 'PHP', chapters: 4 },
  { name: 'Colossians', bookId: 'COL', chapters: 4 },
  { name: '1 Thessalonians', bookId: '1TH', chapters: 5 },
  { name: '2 Thessalonians', bookId: '2TH', chapters: 3 },
  { name: '1 Timothy', bookId: '1TI', chapters: 6 },
  { name: '2 Timothy', bookId: '2TI', chapters: 4 },
  { name: 'Titus', bookId: 'TIT', chapters: 3 },
  { name: 'Philemon', bookId: 'PHM', chapters: 1 },
  { name: 'Hebrews', bookId: 'HEB', chapters: 13 },
  { name: 'James', bookId: 'JAS', chapters: 5 },
  { name: '1 Peter', bookId: '1PE', chapters: 5 },
  { name: '2 Peter', bookId: '2PE', chapters: 3 },
  { name: '1 John', bookId: '1JN', chapters: 5 },
  { name: '2 John', bookId: '2JN', chapters: 1 },
  { name: '3 John', bookId: '3JN', chapters: 1 },
  { name: 'Jude', bookId: 'JUD', chapters: 1 },
  { name: 'Revelation', bookId: 'REV', chapters: 22 },
]

export interface ChapterRef {
  book: string
  bookId: string
  chapter: number
}

function expandBooks(books: BookSpec[]): ChapterRef[] {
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

  if (planId === 'nt-psalms') {
    return {
      dayOfYear: day,
      passages: [
        {
          id: 'nt',
          label: 'New Testament',
          reference: ntStream[idx].reference,
          chapters: ntStream[idx].chapters,
        },
        {
          id: 'wisdom',
          label: 'Psalms & Proverbs',
          reference: wisdomStream[idx].reference,
          chapters: wisdomStream[idx].chapters,
        },
      ],
    }
  }

  return {
    dayOfYear: day,
    passages: [
      {
        id: 'ot',
        label: 'Old Testament',
        reference: otStream[idx].reference,
        chapters: otStream[idx].chapters,
      },
      {
        id: 'wisdom',
        label: 'Psalms & Proverbs',
        reference: wisdomStream[idx].reference,
        chapters: wisdomStream[idx].chapters,
      },
      {
        id: 'nt',
        label: 'New Testament',
        reference: ntStream[idx].reference,
        chapters: ntStream[idx].chapters,
      },
    ],
  }
}

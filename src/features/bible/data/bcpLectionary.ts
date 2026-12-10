import holyDaysRaw from '@/features/bible/data/bcp/dol-holy-days.min.json'
import year1Raw from '@/features/bible/data/bcp/dol-year-1.min.json'
import year2Raw from '@/features/bible/data/bcp/dol-year-2.min.json'
import { resolveLiturgicalDay, type LiturgicalDayInfo } from '@/features/bible/data/liturgicalCalendar'

interface BcpLessonsFlat {
  first?: string
  second?: string
  third?: string
  gospel?: string
  altFirst?: string
  altGospel?: string
  morning?: { first?: string; second?: string; gospel?: string }
  evening?: { first?: string; second?: string; gospel?: string }
}

interface BcpEntry {
  year?: string
  season?: string
  week?: string
  day?: string
  title?: string
  psalms?: {
    morning?: string[]
    evening?: string[]
  }
  lessons?: BcpLessonsFlat
}

const year1Entries = year1Raw as BcpEntry[]
const year2Entries = year2Raw as BcpEntry[]
const holyDayEntries = holyDaysRaw as BcpEntry[]

/** Upstream dataset typos corrected to standard 1979 BCP calendar dates */
const HOLY_DAY_DATE_FIXES: Record<string, string> = {
  'Saint Andrew the Apostle': 'Nov 30',
  'Holy Cross Day': 'Sep 14',
}

const APOCRYPHA_PREFIXES = new Set([
  '1 macc',
  '2 macc',
  '1 esd',
  '2 esd',
  'bar',
  'jdt',
  'sir',
  'wis',
  'tob',
  'sus',
  'bel',
  'pr azar',
  'pr man',
])

const BOOK_NAME_MAP: Record<string, string> = {
  gen: 'Genesis',
  exod: 'Exodus',
  lev: 'Leviticus',
  num: 'Numbers',
  deut: 'Deuteronomy',
  josh: 'Joshua',
  judg: 'Judges',
  ruth: 'Ruth',
  '1 sam': '1 Samuel',
  '2 sam': '2 Samuel',
  '1 kgs': '1 Kings',
  '1 kings': '1 Kings',
  '2 kgs': '2 Kings',
  '2 kings': '2 Kings',
  '1 chr': '1 Chronicles',
  '2 chr': '2 Chronicles',
  ezra: 'Ezra',
  neh: 'Nehemiah',
  esth: 'Esther',
  job: 'Job',
  prov: 'Proverbs',
  eccles: 'Ecclesiastes',
  isa: 'Isaiah',
  jer: 'Jeremiah',
  lam: 'Lamentations',
  ezek: 'Ezekiel',
  dan: 'Daniel',
  hos: 'Hosea',
  joel: 'Joel',
  amos: 'Amos',
  obad: 'Obadiah',
  jonah: 'Jonah',
  mic: 'Micah',
  nah: 'Nahum',
  hab: 'Habakkuk',
  zeph: 'Zephaniah',
  hag: 'Haggai',
  zech: 'Zechariah',
  mal: 'Malachi',
  matt: 'Matthew',
  mark: 'Mark',
  luke: 'Luke',
  john: 'John',
  acts: 'Acts',
  rom: 'Romans',
  '1 cor': '1 Corinthians',
  '2 cor': '2 Corinthians',
  gal: 'Galatians',
  eph: 'Ephesians',
  phil: 'Philippians',
  col: 'Colossians',
  '1 thess': '1 Thessalonians',
  '2 thess': '2 Thessalonians',
  '1 tim': '1 Timothy',
  '2 tim': '2 Timothy',
  titus: 'Titus',
  phlm: 'Philemon',
  heb: 'Hebrews',
  jas: 'James',
  james: 'James',
  '1 pet': '1 Peter',
  '2 pet': '2 Peter',
  '1 john': '1 John',
  '2 john': '2 John',
  '3 john': '3 John',
  jude: 'Jude',
  rev: 'Revelation',
}

function cleanVerseRange(raw: string): string {
  return raw
    .trim()
    .replace(/–/g, '-')
    .replace(/([0-9a-zA-Z])\(/g, '$1,(')
    .replace(/\)([0-9a-zA-Z])/g, '),$1')
    .replace(/[()[\]]/g, '')
    .replace(/,\s*,+/g, ',')
    .replace(/,+/g, ',')
    .trim()
}

/**
 * Normalizes a BCP Scripture citation for the ESV API, returning `null`
 * if the citation belongs to the Apocrypha (not served by api.esv.org).
 */
export function normalizeBcpCitation(raw: string): string | null {
  const trimmed = cleanVerseRange(raw)
  if (!trimmed) return null

  const match = trimmed.match(/^([1-3]?\s*[A-Za-z.]+)\s+(.+)$/)
  if (!match) return trimmed

  const prefix = match[1].replace(/\./g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  const rest = match[2].trim()

  if (APOCRYPHA_PREFIXES.has(prefix)) {
    return null
  }

  const canonicalBook = BOOK_NAME_MAP[prefix]
  if (!canonicalBook) {
    return `${match[1].trim()} ${rest}`
  }

  return `${canonicalBook} ${rest}`
}

function normalizePsalmItem(raw: string): string {
  return `Psalm ${cleanVerseRange(raw)}`
}

export function formatBcpPsalms(psalms: string[] | undefined): string | null {
  if (!psalms || psalms.length === 0) return null
  return psalms.map(normalizePsalmItem).join('; ')
}

function findHolyDayEntry(info: LiturgicalDayInfo): BcpEntry | undefined {
  if (info.isThanksgiving) {
    return holyDayEntries.find((e) => e.title === 'Thanksgiving Day')
  }
  if (!info.allowHolyDayOverride) return undefined

  return holyDayEntries.find((e) => {
    // Only full Holy Days (with morning lessons) override the entire day
    if (!e.lessons?.morning) return false
    const effectiveDay = (e.title && HOLY_DAY_DATE_FIXES[e.title]) || e.day
    return effectiveDay === info.monthDayKey
  })
}

function findSeasonalEntry(info: LiturgicalDayInfo): BcpEntry | undefined {
  const entries = info.liturgicalYear === 'Year One' ? year1Entries : year2Entries

  // 1. Special Sunday titles (1 Christmas, 2 Christmas, Holy Name on Sunday, Trinity Sunday)
  if (info.specialTitle) {
    const byTitle = entries.find((e) => e.title === info.specialTitle)
    if (byTitle) return byTitle
  }

  // 2. Fixed calendar days within Advent/Christmas/Epiphany (Dec 24, Dec 25, Dec 29-Jan 12)
  const byMonthDay = entries.find(
    (e) => e.season === info.season && e.week === info.week && e.day === info.monthDayKey,
  )
  if (byMonthDay) return byMonthDay

  // 3. Standard seasonal week + day-of-week lookup
  const byWeekDay = entries.find(
    (e) => e.season === info.season && e.week === info.week && e.day === info.dayOfWeek,
  )
  if (byWeekDay) return byWeekDay

  // 4. Fallback for Epiphany 1-12 if week transitioned before/after Jan 12
  if (info.season === 'Epiphany') {
    const epiphanyFollow = entries.find(
      (e) => e.season === 'Epiphany' && e.week === 'The Epiphany and Following' && e.day === info.dayOfWeek,
    )
    if (epiphanyFollow) return epiphanyFollow
  }

  return undefined
}

export interface BcpPassage {
  id: string
  label: string
  reference: string
}

export interface BcpDailyResult {
  info: LiturgicalDayInfo
  title?: string
  passages: BcpPassage[]
}

export function getBcpDailyReadings(date: Date): BcpDailyResult {
  const info = resolveLiturgicalDay(date)
  const entry = findHolyDayEntry(info) ?? findSeasonalEntry(info)

  const passages: BcpPassage[] = []
  if (!entry) {
    return { info, passages }
  }

  const morningPsalms = formatBcpPsalms(entry.psalms?.morning)
  const eveningPsalms = formatBcpPsalms(entry.psalms?.evening)
  const lessons = entry.lessons

  if (lessons && (lessons.morning || lessons.evening)) {
    if (morningPsalms) {
      passages.push({ id: 'bcp-mp-psalm', label: 'Morning Psalms', reference: morningPsalms })
    }

    const mFirst = lessons.morning?.first && normalizeBcpCitation(lessons.morning.first)
    if (mFirst) passages.push({ id: 'bcp-mp-1', label: 'Morning First', reference: mFirst })

    const mSecond = lessons.morning?.second && normalizeBcpCitation(lessons.morning.second)
    if (mSecond) passages.push({ id: 'bcp-mp-2', label: 'Morning Second', reference: mSecond })

    const mGospel = lessons.morning?.gospel && normalizeBcpCitation(lessons.morning.gospel)
    if (mGospel) passages.push({ id: 'bcp-mp-gospel', label: 'Morning Gospel', reference: mGospel })

    if (eveningPsalms) {
      passages.push({ id: 'bcp-ep-psalm', label: 'Evening Psalms', reference: eveningPsalms })
    }

    const eFirst = lessons.evening?.first && normalizeBcpCitation(lessons.evening.first)
    if (eFirst) passages.push({ id: 'bcp-ep-1', label: 'Evening First', reference: eFirst })

    const eSecond = lessons.evening?.second && normalizeBcpCitation(lessons.evening.second)
    if (eSecond) passages.push({ id: 'bcp-ep-2', label: 'Evening Second', reference: eSecond })

    const eGospel = lessons.evening?.gospel && normalizeBcpCitation(lessons.evening.gospel)
    if (eGospel) passages.push({ id: 'bcp-ep-gospel', label: 'Evening Gospel', reference: eGospel })
  } else {
    if (morningPsalms) {
      passages.push({ id: 'bcp-mp-psalm', label: 'Morning Psalms', reference: morningPsalms })
    }

    if (lessons) {
      const first = lessons.first && normalizeBcpCitation(lessons.first)
      if (first) passages.push({ id: 'bcp-first', label: 'First Lesson', reference: first })

      const second = lessons.second && normalizeBcpCitation(lessons.second)
      if (second) passages.push({ id: 'bcp-second', label: 'Second Lesson', reference: second })

      const third = lessons.third && normalizeBcpCitation(lessons.third)
      if (third) passages.push({ id: 'bcp-third', label: 'Third Lesson', reference: third })
    }

    if (eveningPsalms) {
      passages.push({ id: 'bcp-ep-psalm', label: 'Evening Psalms', reference: eveningPsalms })
    }

    if (lessons) {
      const gospel = lessons.gospel && normalizeBcpCitation(lessons.gospel)
      if (gospel) passages.push({ id: 'bcp-gospel', label: 'Gospel', reference: gospel })
    }
  }

  return {
    info,
    title: entry.title,
    passages,
  }
}

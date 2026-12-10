export type LiturgicalYear = 'Year One' | 'Year Two'

export type LiturgicalSeason =
  | 'Advent'
  | 'Christmas'
  | 'Epiphany'
  | 'Lent'
  | 'Easter'
  | 'The Season after Pentecost'

export interface LiturgicalDayInfo {
  liturgicalYear: LiturgicalYear
  season: LiturgicalSeason
  week: string | undefined
  dayOfWeek: string
  /** Fixed calendar key like "Dec 25" or "Jan 6" when applicable */
  monthDayKey: string
  /** True if a fixed-date Holy Day (excluding Sundays/Holy Week/Easter Week) applies */
  allowHolyDayOverride: boolean
  /** True for 4th Thursday of November (US Thanksgiving Day) */
  isThanksgiving: boolean
  /** Special Sunday/feast title override for Christmas/Epiphany/Trinity/etc. */
  specialTitle?: string
}

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

const MONTH_SHORT = [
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

const MS_PER_DAY = 86_400_000

/** Creates a UTC midnight timestamp to avoid DST arithmetic drift. */
function toUtcDayMs(year: number, monthIndex: number, day: number): number {
  return Date.UTC(year, monthIndex, day)
}

function dateToUtcDayMs(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function diffDays(aUtcMs: number, bUtcMs: number): number {
  return Math.round((aUtcMs - bUtcMs) / MS_PER_DAY)
}

/**
 * Anonymous Gregorian Computus algorithm for Easter Sunday (monthIndex is 0-based).
 */
export function getEasterSunday(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month, day)
}

/**
 * First Sunday of Advent: the Sunday closest to St. Andrew's Day (Nov 30),
 * which is always between Nov 27 and Dec 3 inclusive.
 */
export function getAdventOneSunday(year: number): Date {
  const nov30 = new Date(year, 10, 30)
  const dow = nov30.getDay() // 0 = Sun ... 6 = Sat
  const offset = dow <= 3 ? -dow : 7 - dow
  return new Date(year, 10, 30 + offset)
}

/**
 * Finds the Sunday closest to a given month/day (0-based monthIndex).
 */
function getSundayClosestTo(year: number, monthIndex: number, day: number): number {
  const targetMs = toUtcDayMs(year, monthIndex, day)
  const dow = new Date(targetMs).getUTCDay()
  const offset = dow <= 3 ? -dow : 7 - dow
  return targetMs + offset * MS_PER_DAY
}

export function isThanksgivingDay(date: Date): boolean {
  // 4th Thursday of November
  return date.getMonth() === 10 && date.getDay() === 4 && date.getDate() >= 22 && date.getDate() <= 28
}

/**
 * Resolves a calendar Date into its 1979 BCP Daily Office liturgical coordinates.
 */
export function resolveLiturgicalDay(date: Date): LiturgicalDayInfo {
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  const dow = date.getDay()
  const dayOfWeek = DAY_NAMES[dow]
  const monthDayKey = `${MONTH_SHORT[month]} ${day}`
  const targetMs = dateToUtcDayMs(date)

  // Determine liturgical year: Advent 1 starts the next liturgical year
  const adventThisYearMs = dateToUtcDayMs(getAdventOneSunday(year))
  const inNewLiturgicalYear = targetMs >= adventThisYearMs
  const liturgicalYearNumber = inNewLiturgicalYear ? year + 1 : year
  const liturgicalYear: LiturgicalYear = liturgicalYearNumber % 2 === 1 ? 'Year One' : 'Year Two'

  const easterMs = dateToUtcDayMs(getEasterSunday(year))
  const ashWednesdayMs = easterMs - 46 * MS_PER_DAY
  const palmSundayMs = easterMs - 7 * MS_PER_DAY
  const easterWeekEndMs = easterMs + 6 * MS_PER_DAY
  const pentecostMs = easterMs + 49 * MS_PER_DAY
  const trinityMs = easterMs + 56 * MS_PER_DAY

  const christmasMs = toUtcDayMs(year, 11, 25)
  const epiphanyMs = toUtcDayMs(year, 0, 6)
  const epiphanyDow = new Date(epiphanyMs).getUTCDay()
  // Baptism of Our Lord (1 Epiphany): first Sunday after Jan 6
  const epiphany1SundayMs = epiphanyMs + ((7 - epiphanyDow) % 7 || 7) * MS_PER_DAY

  const thanksgiving = isThanksgivingDay(date)

  // 1. Advent (Advent 1 through Dec 24)
  if (inNewLiturgicalYear && targetMs < christmasMs) {
    const daysSinceAdvent = diffDays(targetMs, adventThisYearMs)
    const adventWeek = Math.min(4, Math.floor(daysSinceAdvent / 7) + 1)
    return {
      liturgicalYear,
      season: 'Advent',
      week: `Week of ${adventWeek} Advent`,
      dayOfWeek,
      monthDayKey,
      allowHolyDayOverride: dow !== 0 && monthDayKey !== 'Dec 24',
      isThanksgiving: false,
    }
  }

  // 2. Christmas (Dec 25 through Jan 5)
  if (targetMs >= christmasMs || targetMs < epiphanyMs) {
    const isSunday = dow === 0
    let specialTitle: string | undefined
    if (isSunday && month === 11 && day >= 26) {
      specialTitle = 'The First Sunday after Christmas'
    } else if (isSunday && month === 0 && day === 1) {
      // Jan 1 is always Holy Name in BCP
      specialTitle = 'The Holy Name of Our Lord Jesus Christ'
    } else if (isSunday && month === 0 && day >= 2 && day <= 5) {
      specialTitle = 'The Second Sunday after Christmas'
    }

    return {
      liturgicalYear,
      season: 'Christmas',
      week: 'Christmas Day and Following',
      dayOfWeek,
      monthDayKey,
      // Dec 26-28 are Holy Days (St. Stephen, St. John, Holy Innocents) unless Sunday
      allowHolyDayOverride: !isSunday && monthDayKey !== 'Dec 25' && monthDayKey !== 'Jan 1',
      isThanksgiving: false,
      specialTitle,
    }
  }

  // 3. Epiphany (Jan 6 through Tuesday before Ash Wednesday)
  if (targetMs < ashWednesdayMs) {
    if (targetMs < epiphany1SundayMs) {
      return {
        liturgicalYear,
        season: 'Epiphany',
        week: 'The Epiphany and Following',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: false,
        isThanksgiving: false,
      }
    }

    const lastEpiphanySundayMs = ashWednesdayMs - 3 * MS_PER_DAY
    if (targetMs >= lastEpiphanySundayMs) {
      return {
        liturgicalYear,
        season: 'Epiphany',
        week: 'Week of Last Epiphany',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: dow !== 0,
        isThanksgiving: false,
      }
    }

    const epiphanyWeek = Math.floor(diffDays(targetMs, epiphany1SundayMs) / 7) + 1
    return {
      liturgicalYear,
      season: 'Epiphany',
      week: `Week of ${epiphanyWeek} Epiphany`,
      dayOfWeek,
      monthDayKey,
      allowHolyDayOverride: dow !== 0,
      isThanksgiving: false,
    }
  }

  // 4. Lent (Ash Wednesday through Holy Saturday)
  if (targetMs < easterMs) {
    if (targetMs < easterMs - 42 * MS_PER_DAY) {
      return {
        liturgicalYear,
        season: 'Lent',
        week: 'Ash Wednesday and Following',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: false,
        isThanksgiving: false,
      }
    }

    if (targetMs >= palmSundayMs) {
      return {
        liturgicalYear,
        season: 'Lent',
        week: 'Holy Week',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: false,
        isThanksgiving: false,
      }
    }

    const lent1SundayMs = easterMs - 42 * MS_PER_DAY
    const lentWeek = Math.floor(diffDays(targetMs, lent1SundayMs) / 7) + 1
    return {
      liturgicalYear,
      season: 'Lent',
      week: `Week of ${lentWeek} Lent`,
      dayOfWeek,
      monthDayKey,
      allowHolyDayOverride: dow !== 0,
      isThanksgiving: false,
    }
  }

  // 5. Easter (Easter Day through Pentecost Sunday)
  if (targetMs <= pentecostMs) {
    if (targetMs === pentecostMs) {
      return {
        liturgicalYear,
        season: 'Easter',
        week: 'Pentecost',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: false,
        isThanksgiving: false,
      }
    }

    if (targetMs <= easterWeekEndMs) {
      return {
        liturgicalYear,
        season: 'Easter',
        week: 'Easter Week',
        dayOfWeek,
        monthDayKey,
        allowHolyDayOverride: false,
        isThanksgiving: false,
      }
    }

    const easterWeek = Math.floor(diffDays(targetMs, easterMs) / 7) + 1
    return {
      liturgicalYear,
      season: 'Easter',
      week: `Week of ${easterWeek} Easter`,
      dayOfWeek,
      monthDayKey,
      allowHolyDayOverride: dow !== 0,
      isThanksgiving: false,
    }
  }

  // 6. The Season after Pentecost (Monday after Pentecost through Saturday before Advent 1)
  if (targetMs === trinityMs) {
    return {
      liturgicalYear,
      season: 'The Season after Pentecost',
      week: undefined,
      dayOfWeek,
      monthDayKey,
      allowHolyDayOverride: false,
      isThanksgiving: false,
      specialTitle: 'The First Sunday after Pentecost: Trinity Sunday',
    }
  }

  // Proper 1 is the week of the Sunday closest to May 11
  const proper1SundayMs = getSundayClosestTo(year, 4, 11)
  const properNumber = Math.min(29, Math.max(1, Math.floor(diffDays(targetMs, proper1SundayMs) / 7) + 1))

  return {
    liturgicalYear,
    season: 'The Season after Pentecost',
    week: `Proper ${properNumber}`,
    dayOfWeek,
    monthDayKey,
    // Nov 1 (All Saints' Day) is a Principal Feast observed even if it falls on Sunday
    allowHolyDayOverride: dow !== 0 || monthDayKey === 'Nov 1',
    isThanksgiving: thanksgiving,
  }
}

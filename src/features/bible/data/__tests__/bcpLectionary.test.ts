import { describe, expect, it } from 'vitest'
import { getBcpDailyReadings, normalizeBcpCitation } from '@/features/bible/data/bcpLectionary'
import {
  getAdventOneSunday,
  getEasterSunday,
  resolveLiturgicalDay,
} from '@/features/bible/data/liturgicalCalendar'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { formatDateKey } from '@/lib/date'

describe('Liturgical Calendar (1979 BCP)', () => {
  it('computes Gregorian Easter Sunday accurately including early and late extremes', () => {
    expect(formatDateKey(getEasterSunday(2008))).toBe('2008-03-23')
    expect(formatDateKey(getEasterSunday(2024))).toBe('2024-03-31')
    expect(formatDateKey(getEasterSunday(2025))).toBe('2025-04-20')
    expect(formatDateKey(getEasterSunday(2026))).toBe('2026-04-05')
    expect(formatDateKey(getEasterSunday(2027))).toBe('2027-03-28')
    expect(formatDateKey(getEasterSunday(2028))).toBe('2028-04-16')
    expect(formatDateKey(getEasterSunday(2038))).toBe('2038-04-25')
  })

  it('computes Advent 1 and transitions between Year One and Year Two', () => {
    expect(formatDateKey(getAdventOneSunday(2025))).toBe('2025-11-30')
    expect(formatDateKey(getAdventOneSunday(2026))).toBe('2026-11-29')

    const dayBeforeAdvent = resolveLiturgicalDay(new Date(2026, 10, 28))
    expect(dayBeforeAdvent.liturgicalYear).toBe('Year Two')
    expect(dayBeforeAdvent.season).toBe('The Season after Pentecost')
    expect(dayBeforeAdvent.week).toBe('Proper 29')

    const adventOne = resolveLiturgicalDay(new Date(2026, 10, 29))
    expect(adventOne.liturgicalYear).toBe('Year One')
    expect(adventOne.season).toBe('Advent')
    expect(adventOne.week).toBe('Week of 1 Advent')

    const dec9 = resolveLiturgicalDay(new Date(2026, 11, 9))
    expect(dec9.liturgicalYear).toBe('Year One')
    expect(dec9.season).toBe('Advent')
    expect(dec9.week).toBe('Week of 2 Advent')
    expect(dec9.dayOfWeek).toBe('Wednesday')
  })

  it('resolves movable feasts and seasons for 2026', () => {
    // Ash Wednesday (Feb 18, 2026)
    const ashWed = resolveLiturgicalDay(new Date(2026, 1, 18))
    expect(ashWed.season).toBe('Lent')
    expect(ashWed.week).toBe('Ash Wednesday and Following')
    expect(ashWed.dayOfWeek).toBe('Wednesday')

    // Palm Sunday (Mar 29, 2026)
    const palmSun = resolveLiturgicalDay(new Date(2026, 2, 29))
    expect(palmSun.season).toBe('Lent')
    expect(palmSun.week).toBe('Holy Week')

    // Easter Day (Apr 5, 2026)
    const easter = resolveLiturgicalDay(new Date(2026, 3, 5))
    expect(easter.season).toBe('Easter')
    expect(easter.week).toBe('Easter Week')
    expect(easter.dayOfWeek).toBe('Sunday')

    // Pentecost (May 24, 2026)
    const pentecost = resolveLiturgicalDay(new Date(2026, 4, 24))
    expect(pentecost.season).toBe('Easter')
    expect(pentecost.week).toBe('Pentecost')

    // Trinity Sunday (May 31, 2026)
    const trinity = resolveLiturgicalDay(new Date(2026, 4, 31))
    expect(trinity.season).toBe('The Season after Pentecost')
    expect(trinity.specialTitle).toBe('The First Sunday after Pentecost: Trinity Sunday')
  })

  it('applies Holy Day overrides and Holy Week precedence rules', () => {
    // All Saints' Day (Nov 1, 2026 - Sunday) is a Principal Feast
    const allSaints = getBcpDailyReadings(new Date(2026, 10, 1))
    expect(allSaints.title).toBe("All Saints' Day")

    // Thanksgiving Day (Nov 26, 2026 - 4th Thursday of Nov)
    const thanksgiving = getBcpDailyReadings(new Date(2026, 10, 26))
    expect(thanksgiving.title).toBe('Thanksgiving Day')

    // Christmas Day (Dec 25) & St. Stephen (Dec 26, 2026 - Saturday)
    expect(getBcpDailyReadings(new Date(2026, 11, 25)).title).toBe(
      'The Nativity of Our Lord Jesus Christ: Christmas Day',
    )
    expect(getBcpDailyReadings(new Date(2026, 11, 26)).title).toBe(
      'Saint Stephen, Deacon and Martyr',
    )

    // Mar 25, 2016 was Good Friday -> Holy Week takes precedence over Annunciation
    const goodFriday2016 = getBcpDailyReadings(new Date(2016, 2, 25))
    expect(goodFriday2016.info.season).toBe('Lent')
    expect(goodFriday2016.info.week).toBe('Holy Week')
    expect(goodFriday2016.title).not.toContain('Annuciation')
  })

  it('orders Morning readings before Evening readings in liturgical sequence', () => {
    const normalDay = getBcpDailyReadings(new Date(2026, 11, 9))
    expect(normalDay.passages.map((p) => p.label)).toEqual([
      'Morning Psalms',
      'First Lesson',
      'Second Lesson',
      'Evening Psalms',
      'Gospel',
    ])

    const holyDay = getBcpDailyReadings(new Date(2026, 11, 26))
    expect(holyDay.passages.map((p) => p.label)).toEqual([
      'Morning Psalms',
      'Morning First',
      'Morning Second',
      'Evening Psalms',
      'Evening Second',
    ])
  })
})

describe('BCP Lectionary Citation Normalization & Full-Year Coverage', () => {
  it('filters Apocrypha books and normalizes canonical book names for ESV', () => {
    expect(normalizeBcpCitation('Wis 7:7-14')).toBeNull()
    expect(normalizeBcpCitation('Sir 2:1-11')).toBeNull()
    expect(normalizeBcpCitation('1 Macc 1:1-15')).toBeNull()
    expect(normalizeBcpCitation('Bar 3:24-37')).toBeNull()
    expect(normalizeBcpCitation('Exod 12:1–14')).toBe('Exodus 12:1-14')
    expect(normalizeBcpCitation('1 cor 5:6b–8')).toBe('1 Corinthians 5:6b-8')
    expect(normalizeBcpCitation('Jas 1:1–15')).toBe('James 1:1-15')
  })

  it('resolves non-empty canonical passages for every day across 2008, 2025-2028, and 2038', () => {
    const ranges: Array<[Date, Date]> = [
      [new Date(2008, 0, 1), new Date(2008, 11, 31)],
      [new Date(2025, 0, 1), new Date(2028, 11, 31)],
      [new Date(2038, 0, 1), new Date(2038, 11, 31)],
    ]

    for (const [start, end] of ranges) {
      for (const cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
        const reading = getDailyReading(cur, 'bcp-daily-office')
        expect(
          reading.passages.length,
          `Expected passages for ${formatDateKey(cur)}`,
        ).toBeGreaterThan(0)

        for (const p of reading.passages) {
          expect(p.reference).not.toMatch(/undefined|null|\[|\]|\(|\)/)
          expect(p.reference).not.toMatch(/\b(Macc|Esd|Sirach|Wisdom|Baruch|Judith|Tobit)\b/i)
        }
      }
    }
  })
})

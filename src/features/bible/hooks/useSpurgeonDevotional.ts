import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'

export interface SpurgeonRawEntry {
  date: string
  time: 'am' | 'pm'
  month: number
  day: number
  keyverse: string
  body: string
}

export interface SpurgeonReading {
  keyverse: string
  paragraphs: string[]
}

export interface SpurgeonDayDevotional {
  am: SpurgeonReading | null
  pm: SpurgeonReading | null
}

export function splitDevotionalSentences(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
    return Array.from(segmenter.segment(text), (s) => s.segment).filter(Boolean)
  }
  return text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [text]
}

export function parseSpurgeonEntry(entry: SpurgeonRawEntry | undefined): SpurgeonReading | null {
  if (!entry) return null

  const rawBlocks = entry.body.split(/\r?\n\s*\r?\n/)
  const paragraphs = rawBlocks
    .slice(1)
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  return {
    keyverse: entry.keyverse.replace(/\s+/g, ' ').trim(),
    paragraphs,
  }
}

/**
 * Returns a deterministic map of `sentenceIndex -> text` matching `DevotionalCard`'s rendering:
 * `0` is the key verse, and `1..N` are the sentences across `reading.paragraphs`.
 */
export function getDevotionalSentenceMap(reading: SpurgeonReading): Map<number, string> {
  const map = new Map<number, string>()
  map.set(0, reading.keyverse)
  let nextIndex = 1
  for (const paragraph of reading.paragraphs) {
    for (const sentence of splitDevotionalSentences(paragraph)) {
      map.set(nextIndex++, sentence.trim())
    }
  }
  return map
}

async function loadSpurgeonEntries(): Promise<SpurgeonRawEntry[]> {
  const mod = await import('@/features/bible/data/spurgeon/m_e.json')
  return mod.default as SpurgeonRawEntry[]
}

export function useSpurgeonDevotional(date: Date, enabled: boolean) {
  const month = date.getMonth() + 1
  const day = date.getDate()

  const select = useCallback(
    (entries: SpurgeonRawEntry[]): SpurgeonDayDevotional => {
      const am = entries.find((e) => e.month === month && e.day === day && e.time === 'am')
      const pm = entries.find((e) => e.month === month && e.day === day && e.time === 'pm')
      return {
        am: parseSpurgeonEntry(am),
        pm: parseSpurgeonEntry(pm),
      }
    },
    [month, day],
  )

  return useQuery({
    queryKey: ['spurgeon-morning-evening'],
    queryFn: loadSpurgeonEntries,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    select,
  })
}

export function useAllSpurgeonDevotionals(enabled: boolean) {
  return useQuery({
    queryKey: ['spurgeon-morning-evening'],
    queryFn: loadSpurgeonEntries,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

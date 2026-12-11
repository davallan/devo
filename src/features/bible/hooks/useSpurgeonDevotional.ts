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
  heading: string
  keyverse: string
  paragraphs: string[]
}

export interface SpurgeonDayDevotional {
  am: SpurgeonReading | null
  pm: SpurgeonReading | null
}

function parseEntry(entry: SpurgeonRawEntry | undefined): SpurgeonReading | null {
  if (!entry) return null

  const blocks = entry.body
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  // First block is "<Month> <Day> — Morning/Evening Reading", second block is the keyverse
  const heading = blocks[0] ?? (entry.time === 'am' ? 'Morning Reading' : 'Evening Reading')
  const bodyBlocks = blocks.slice(2)

  return {
    heading,
    keyverse: entry.keyverse.replace(/\s+/g, ' ').trim(),
    paragraphs: bodyBlocks.length > 0 ? bodyBlocks : blocks.slice(1),
  }
}

export function useSpurgeonDevotional(date: Date, enabled: boolean) {
  const month = date.getMonth() + 1
  const day = date.getDate()

  return useQuery({
    queryKey: ['spurgeon-morning-evening'],
    queryFn: async () => {
      const mod = await import('@/features/bible/data/spurgeon/m_e.json')
      return mod.default as SpurgeonRawEntry[]
    },
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    select: (entries): SpurgeonDayDevotional => {
      const am = entries.find((e) => e.month === month && e.day === day && e.time === 'am')
      const pm = entries.find((e) => e.month === month && e.day === day && e.time === 'pm')
      return {
        am: parseEntry(am),
        pm: parseEntry(pm),
      }
    },
  })
}

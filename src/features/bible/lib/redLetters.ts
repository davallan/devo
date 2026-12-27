export type VerseRun =
  | { kind: 'text'; text: string; wordsOfJesus: boolean }
  | { kind: 'footnote'; noteId: number }

export interface VerseSlice {
  verseNumber: number
  isFirstSliceOfVerse: boolean
  runs: VerseRun[]
}

export type RenderBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'subtitle'; runs: VerseRun[] }
  | { kind: 'prose'; verses: VerseSlice[] }
  | { kind: 'poem'; level: number; verses: VerseSlice[] }

type TextRun = Extract<VerseRun, { kind: 'text' }>

interface QuotedSegment {
  text: string
  d1Id: number
  d2Id: number
  depth: number
  origRed: boolean
}

const OPEN_DOUBLE = '“'
const CLOSE_DOUBLE = '”'
const OPEN_SINGLE = '‘'
const CLOSE_SINGLE = '’'

function isAsciiLetter(ch: string | undefined): boolean {
  if (!ch) return false
  const code = ch.charCodeAt(0)
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
}

function hasWordChar(text: string): boolean {
  return /[A-Za-z0-9]/.test(text)
}

/**
 * Repairs fragmented `wordsOfJesus` flags in BSB chapter blocks.
 *
 * Upstream `bible.helloao.org` BSB data drops `wordsOfJesus: true` mid-sentence
 * whenever nested USFM markers (such as `\add ... \add*` supplied words) appear
 * inside a `\wj ... \wj*` span, leaving over half of red-letter verses partially
 * or completely uncolored (e.g., Revelation 3).
 *
 * Because BSB uses consistent typographic quotation marks (`“...”`, `‘...’`), we
 * track quote nesting across each chapter's prose/poem text runs and propagate
 * red-letter ownership across the full extent of each quotation belonging to Jesus:
 * - Direct speech (`depth === 1`) owned by Jesus propagates across the entire outer
 *   quotation, including multi-paragraph continuations and nested quotes.
 * - Quoted speech (`depth === 2`, `‘...’`) where another speaker quotes Jesus
 *   propagates only within that inner single-quoted span, never leaking to the
 *   outer speaker.
 */
export function repairChapterRedLetters(blocks: RenderBlock[]): RenderBlock[] {
  let hasAnyWordsOfJesus = false
  for (const block of blocks) {
    if (block.kind !== 'prose' && block.kind !== 'poem') continue
    for (const slice of block.verses) {
      for (const run of slice.runs) {
        if (run.kind === 'text' && run.wordsOfJesus) {
          hasAnyWordsOfJesus = true
          break
        }
      }
      if (hasAnyWordsOfJesus) break
    }
    if (hasAnyWordsOfJesus) break
  }

  if (!hasAnyWordsOfJesus) return blocks

  // Flatten all text runs in reading order with spaces at slice boundaries so
  // intra-word apostrophe checks work across adjacent runs within a slice
  // without ever merging words from different verses or poem lines.
  const flatParts: string[] = []
  const runOffsets = new Map<TextRun, number>()
  let offset = 0
  let isFirstSlice = true

  for (const block of blocks) {
    if (block.kind !== 'prose' && block.kind !== 'poem') continue
    for (const slice of block.verses) {
      if (!isFirstSlice) {
        flatParts.push(' ')
        offset += 1
      }
      isFirstSlice = false
      for (const run of slice.runs) {
        if (run.kind !== 'text') continue
        runOffsets.set(run, offset)
        flatParts.push(run.text)
        offset += run.text.length
      }
    }
  }

  const chapterText = flatParts.join('')
  const firstOpen = chapterText.indexOf(OPEN_DOUBLE)
  const firstClose = chapterText.indexOf(CLOSE_DOUBLE)
  const startsInsideQuote =
    firstClose !== -1 && (firstOpen === -1 || firstClose < firstOpen)

  let depth = startsInsideQuote ? 1 : 0
  let nextD1Id = startsInsideQuote ? 1 : 0
  let currentD1Id = startsInsideQuote ? 1 : 0
  let nextD2Id = 0
  let currentD2Id = 0

  const d1HasDirectRed = new Set<number>()
  const d2HasRed = new Set<number>()
  const segmentedRuns = new Map<TextRun, QuotedSegment[]>()

  // Pass 1: split each text run at quote boundaries and record quote ownership.
  for (const block of blocks) {
    if (block.kind !== 'prose' && block.kind !== 'poem') continue
    for (const slice of block.verses) {
      for (const run of slice.runs) {
        if (run.kind !== 'text') continue
        const baseOffset = runOffsets.get(run) ?? 0
        const segments: QuotedSegment[] = []
        let buf = ''
        let segDepth = depth
        let segD1Id = currentD1Id
        let segD2Id = currentD2Id

        const flushSegment = () => {
          if (!buf) return
          const seg: QuotedSegment = {
            text: buf,
            d1Id: segD1Id,
            d2Id: segD2Id,
            depth: segDepth,
            origRed: run.wordsOfJesus,
          }
          segments.push(seg)
          if (seg.origRed && hasWordChar(seg.text)) {
            if (seg.depth === 1 && seg.d1Id > 0) {
              d1HasDirectRed.add(seg.d1Id)
            } else if ((seg.depth === 2 || seg.depth === 3) && seg.d2Id > 0) {
              d2HasRed.add(seg.d2Id)
            }
          }
          buf = ''
          segDepth = depth
          segD1Id = currentD1Id
          segD2Id = currentD2Id
        }

        const text = run.text
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]!
          if (ch === OPEN_DOUBLE) {
            if (depth === 0) {
              flushSegment()
              depth = 1
              nextD1Id += 1
              currentD1Id = nextD1Id
              segDepth = depth
              segD1Id = currentD1Id
              segD2Id = currentD2Id
              buf += ch
            } else if (depth === 2) {
              flushSegment()
              depth = 3
              segDepth = depth
              segD1Id = currentD1Id
              segD2Id = currentD2Id
              buf += ch
            } else {
              // Paragraph-continuation quote at depth 1 or 3.
              buf += ch
            }
          } else if (ch === CLOSE_DOUBLE) {
            if (depth === 3) {
              buf += ch
              depth = 2
              flushSegment()
            } else if (depth === 1 || depth === 2) {
              buf += ch
              depth = 0
              currentD1Id = 0
              currentD2Id = 0
              flushSegment()
            } else {
              buf += ch
            }
          } else if (ch === OPEN_SINGLE) {
            if (depth === 1) {
              flushSegment()
              depth = 2
              nextD2Id += 1
              currentD2Id = nextD2Id
              segDepth = depth
              segD1Id = currentD1Id
              segD2Id = currentD2Id
              buf += ch
            } else {
              // Paragraph-continuation single quote at depth 2, or quote at depth 0/3.
              buf += ch
            }
          } else if (ch === CLOSE_SINGLE) {
            const globalIdx = baseOffset + i
            const isIntraWordApostrophe =
              isAsciiLetter(chapterText[globalIdx - 1]) &&
              isAsciiLetter(chapterText[globalIdx + 1])
            if (depth === 2 && !isIntraWordApostrophe) {
              buf += ch
              depth = 1
              currentD2Id = 0
              flushSegment()
            } else {
              buf += ch
            }
          } else {
            buf += ch
          }
        }

        flushSegment()
        segmentedRuns.set(run, segments)
      }
    }
  }

  // Pass 2: rebuild slices with resolved wordsOfJesus flags, coalescing adjacent
  // text runs that share the same red-letter state.
  return blocks.map((block) => {
    if (block.kind !== 'prose' && block.kind !== 'poem') return block
    return {
      ...block,
      verses: block.verses.map((slice) => {
        const nextRuns: VerseRun[] = []
        for (const run of slice.runs) {
          if (run.kind !== 'text') {
            nextRuns.push(run)
            continue
          }
          const segments = segmentedRuns.get(run)
          if (!segments) {
            nextRuns.push(run)
            continue
          }
          for (const seg of segments) {
            const wordsOfJesus =
              (seg.d1Id > 0 && d1HasDirectRed.has(seg.d1Id)) ||
              (seg.d2Id > 0 && d2HasRed.has(seg.d2Id)) ||
              seg.origRed
            const prev = nextRuns[nextRuns.length - 1]
            if (prev?.kind === 'text' && prev.wordsOfJesus === wordsOfJesus) {
              prev.text += seg.text
            } else {
              nextRuns.push({ kind: 'text', text: seg.text, wordsOfJesus })
            }
          }
        }
        return { ...slice, runs: nextRuns }
      }),
    }
  })
}

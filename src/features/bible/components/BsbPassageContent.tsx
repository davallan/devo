import { Fragment } from 'react'
import type {
  ChapterContent,
  ChapterHebrewSubtitle,
  ChapterVerse,
  FormattedText,
} from 'free-use-bible-api'
import type { BsbChapterData, BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { cn } from '@/lib/utils'

interface BsbPassageContentProps {
  passage: BsbPassageResult
  activeAudioVerse?: { bookId: string; chapter: number; verse: number } | null
}

interface TextRun {
  text: string
  wordsOfJesus: boolean
}

interface VerseSlice {
  verseNumber: number
  isFirstSliceOfVerse: boolean
  runs: TextRun[]
}

type RenderBlock =
  | { kind: 'book-heading'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'subtitle'; text: string }
  | { kind: 'prose'; verses: VerseSlice[] }
  | { kind: 'poem'; level: number; verses: VerseSlice[] }

type VerseItem = ChapterVerse['content'][number] | (FormattedText & { descriptive?: boolean })

function needsSpaceBetween(prev: string, next: string): boolean {
  if (!prev || !next) return false
  if (/\s$/.test(prev) || /^\s/.test(next)) return false
  if (/[“‘([\u2014]$/.test(prev)) return false
  if (/^[,.;:?!’”)\]\u2014]/.test(next)) return false
  return true
}

function appendRun(runs: TextRun[], text: string, wordsOfJesus: boolean): void {
  if (!text) return
  const lastRun = runs[runs.length - 1]
  const prefix = lastRun && needsSpaceBetween(lastRun.text, text) ? ' ' : ''
  const combined = prefix + text
  if (lastRun && lastRun.wordsOfJesus === wordsOfJesus) {
    lastRun.text += combined
  } else {
    runs.push({ text: combined, wordsOfJesus })
  }
}

function extractSubtitleText(content: ChapterHebrewSubtitle['content']): string {
  let out = ''
  let skippedNote = false
  for (const item of content) {
    if (typeof item === 'string') {
      if (skippedNote && needsSpaceBetween(out, item)) out += ' '
      out += item
      skippedNote = false
    } else if (typeof item === 'object' && item !== null && 'text' in item) {
      if (skippedNote && needsSpaceBetween(out, item.text)) out += ' '
      out += item.text
      skippedNote = false
    } else {
      skippedNote = true
    }
  }
  return out.trim()
}

function buildChapterBlocks(ch: BsbChapterData): RenderBlock[] {
  const blocks: RenderBlock[] = []
  let activeProse: Extract<RenderBlock, { kind: 'prose' }> | null = null
  let activePoem: Extract<RenderBlock, { kind: 'poem' }> | null = null

  const flushParagraphs = () => {
    if (activeProse) {
      if (activeProse.verses.length > 0) blocks.push(activeProse)
      activeProse = null
    }
    if (activePoem) {
      if (activePoem.verses.length > 0) blocks.push(activePoem)
      activePoem = null
    }
  }

  for (const item of ch.chapter.content as ChapterContent[]) {
    if (item.type === 'heading') {
      flushParagraphs()
      const text = item.content.join(' ').trim()
      if (text) blocks.push({ kind: 'heading', text })
      continue
    }

    if (item.type === 'hebrew_subtitle') {
      flushParagraphs()
      const text = extractSubtitleText(item.content)
      if (text) blocks.push({ kind: 'subtitle', text })
      continue
    }

    if (item.type === 'line_break') {
      flushParagraphs()
      continue
    }

    if (item.type === 'verse') {
      let emittedVerseMarker = false
      let currentProseSlice: VerseSlice | null = null
      let currentPoemSlice: VerseSlice | null = null
      let currentPoemLevel: number | null = null
      let skippedFootnote = false
      let justRenderedSubtitle = false

      const ensureProseSlice = (): VerseSlice => {
        if (activePoem) {
          if (activePoem.verses.length > 0) blocks.push(activePoem)
          activePoem = null
        }
        currentPoemSlice = null
        currentPoemLevel = null
        if (!activeProse) {
          activeProse = { kind: 'prose', verses: [] }
        }
        if (!currentProseSlice) {
          currentProseSlice = {
            verseNumber: item.number,
            isFirstSliceOfVerse: !emittedVerseMarker,
            runs: [],
          }
          emittedVerseMarker = true
          activeProse.verses.push(currentProseSlice)
        }
        return currentProseSlice
      }

      const startOrContinuePoemSlice = (level: number): VerseSlice => {
        const clampedLevel = Math.min(3, Math.max(1, level))
        const canContinueSameLine =
          skippedFootnote &&
          activePoem !== null &&
          currentPoemSlice !== null &&
          currentPoemLevel === clampedLevel

        if (canContinueSameLine && currentPoemSlice) {
          return currentPoemSlice
        }

        flushParagraphs()
        currentProseSlice = null
        activePoem = { kind: 'poem', level: clampedLevel, verses: [] }
        currentPoemLevel = clampedLevel
        currentPoemSlice = {
          verseNumber: item.number,
          isFirstSliceOfVerse: !emittedVerseMarker,
          runs: [],
        }
        emittedVerseMarker = true
        activePoem.verses.push(currentPoemSlice)
        return currentPoemSlice
      }

      for (const rawSub of item.content as VerseItem[]) {
        if (typeof rawSub === 'string') {
          justRenderedSubtitle = false
          const slice = ensureProseSlice()
          appendRun(slice.runs, rawSub, false)
          skippedFootnote = false
          continue
        }

        if (typeof rawSub === 'object' && rawSub !== null) {
          if ('text' in rawSub) {
            if ('descriptive' in rawSub && rawSub.descriptive) {
              flushParagraphs()
              currentProseSlice = null
              currentPoemSlice = null
              currentPoemLevel = null
              const text = rawSub.text.trim()
              if (text) {
                blocks.push({ kind: 'subtitle', text })
                justRenderedSubtitle = true
              }
              skippedFootnote = false
              continue
            }

            justRenderedSubtitle = false
            const isWordsOfJesus = Boolean(rawSub.wordsOfJesus)
            if (rawSub.poem !== undefined) {
              const slice = startOrContinuePoemSlice(rawSub.poem)
              appendRun(slice.runs, rawSub.text, isWordsOfJesus)
            } else {
              const slice = ensureProseSlice()
              appendRun(slice.runs, rawSub.text, isWordsOfJesus)
            }
            skippedFootnote = false
            continue
          }

          if ('heading' in rawSub) {
            flushParagraphs()
            currentProseSlice = null
            currentPoemSlice = null
            currentPoemLevel = null
            justRenderedSubtitle = false
            skippedFootnote = false
            const text = rawSub.heading.trim()
            if (text) blocks.push({ kind: 'subheading', text })
            continue
          }

          if ('lineBreak' in rawSub) {
            if (justRenderedSubtitle) {
              justRenderedSubtitle = false
              continue
            }
            flushParagraphs()
            currentProseSlice = null
            currentPoemSlice = null
            currentPoemLevel = null
            skippedFootnote = false
            continue
          }

          if ('noteId' in rawSub) {
            skippedFootnote = true
          }
        }
      }
    }
  }

  flushParagraphs()
  return blocks
}

function renderVerseSlices(
  slices: VerseSlice[],
  ch: BsbChapterData,
  activeAudioVerse?: { bookId: string; chapter: number; verse: number } | null,
) {
  return slices.map((slice, idx) => {
    const isPlaying =
      activeAudioVerse?.bookId === ch.bookId &&
      activeAudioVerse?.chapter === ch.chapterNumber &&
      activeAudioVerse?.verse === slice.verseNumber

    return (
      <Fragment key={`${ch.bookId}-${ch.chapterNumber}-${slice.verseNumber}-${idx}`}>
        {idx > 0 && ' '}
        <span
          className={cn('bible-verse', isPlaying && 'bible-verse-playing')}
          data-book={ch.bookName}
          data-book-id={ch.bookId}
          data-chapter={ch.chapterNumber}
          data-verse={slice.verseNumber}
        >
          {slice.isFirstSliceOfVerse &&
            (slice.verseNumber === 1 ? (
              <span className="chapter-num">{ch.chapterNumber}</span>
            ) : (
              <span className="verse-num">{slice.verseNumber}</span>
            ))}
          {slice.runs.map((run, runIdx) =>
            run.wordsOfJesus ? (
              <span key={runIdx} className="words-of-christ">
                {run.text}
              </span>
            ) : (
              <Fragment key={runIdx}>{run.text}</Fragment>
            ),
          )}
        </span>
      </Fragment>
    )
  })
}

/** Renders structured BSB chapters with prose, poetry, headings, red-letter text, and verse spans. */
export function BsbPassageContent({ passage, activeAudioVerse }: BsbPassageContentProps) {
  const distinctBooks = new Set(passage.chapters.map((c) => c.bookId))
  const hasMultipleBooks = distinctBooks.size > 1

  return (
    <>
      {passage.chapters.map((ch, chapterIdx) => {
        const showBookHeading =
          hasMultipleBooks &&
          (chapterIdx === 0 || passage.chapters[chapterIdx - 1]?.bookId !== ch.bookId)
        const blocks = buildChapterBlocks(ch)

        return (
          <Fragment key={`${ch.bookId}-${ch.chapterNumber}`}>
            {showBookHeading && <h2>{ch.bookName}</h2>}
            {blocks.map((block, idx) => {
              const key = `${ch.bookId}-${ch.chapterNumber}-${idx}`
              switch (block.kind) {
                case 'book-heading':
                  return <h2 key={key}>{block.text}</h2>
                case 'heading':
                  return <h3 key={key}>{block.text}</h3>
                case 'subheading':
                  return <h4 key={key}>{block.text}</h4>
                case 'subtitle':
                  return (
                    <p key={key} className="bible-subtitle">
                      {block.text}
                    </p>
                  )
                case 'prose':
                  return <p key={key}>{renderVerseSlices(block.verses, ch, activeAudioVerse)}</p>
                case 'poem':
                  return (
                    <p key={key} className="bible-poem" data-poem-level={block.level}>
                      {renderVerseSlices(block.verses, ch, activeAudioVerse)}
                    </p>
                  )
              }
            })}
          </Fragment>
        )
      })}
      <p className="copyright">
        Scripture ·{' '}
        <a href="https://berean.bible" target="_blank" rel="noreferrer">
          BSB
        </a>
      </p>
    </>
  )
}

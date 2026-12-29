import { Fragment, memo, useMemo } from 'react'
import { Bookmark } from 'lucide-react'
import type {
  ChapterContent,
  ChapterHebrewSubtitle,
  ChapterVerse,
  FormattedText,
} from 'free-use-bible-api'
import type { BsbChapterData, BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { makeBookmarkKey } from '@/features/bible/lib/bookmarks'
import { getFootnoteMarkerMap } from '@/features/bible/lib/footnoteRefs'
import { makeBibleHighlightKey } from '@/features/bible/lib/highlights'
import {
  repairChapterRedLetters,
  type RenderBlock,
  type VerseRun,
  type VerseSlice,
} from '@/features/bible/lib/redLetters'

interface BsbPassageContentProps {
  passage: BsbPassageResult
  highlightedVerses?: ReadonlySet<string>
  bookmarkedVerses?: ReadonlySet<string>
  onFootnoteClick?: (noteId: number) => void
}

type VerseItem = ChapterVerse['content'][number] | (FormattedText & { descriptive?: boolean })

function needsSpaceBetween(prev: string, next: string): boolean {
  if (!prev || !next) return false
  if (/\s$/.test(prev) || /^\s/.test(next)) return false
  if (/[“‘([\u2014]$/.test(prev)) return false
  if (/^[,.;:?!’”)\]\u2014]/.test(next)) return false
  return true
}

function appendRun(runs: VerseRun[], text: string, wordsOfJesus: boolean): void {
  if (!text) return
  let lastTextRun: Extract<VerseRun, { kind: 'text' }> | undefined
  for (let i = runs.length - 1; i >= 0; i--) {
    const candidate = runs[i]
    if (candidate?.kind === 'text') {
      lastTextRun = candidate
      break
    }
  }
  const prefix = lastTextRun && needsSpaceBetween(lastTextRun.text, text) ? ' ' : ''
  const combined = prefix + text
  const trailing = runs[runs.length - 1]
  if (trailing?.kind === 'text' && trailing.wordsOfJesus === wordsOfJesus) {
    trailing.text += combined
  } else {
    runs.push({ kind: 'text', text: combined, wordsOfJesus })
  }
}

function extractSubtitleRuns(content: ChapterHebrewSubtitle['content']): VerseRun[] {
  const runs: VerseRun[] = []
  for (const item of content) {
    if (typeof item === 'string') {
      appendRun(runs, item.trim(), false)
    } else if (typeof item === 'object' && item !== null) {
      if ('text' in item) {
        appendRun(runs, item.text.trim(), false)
      } else if ('noteId' in item && typeof item.noteId === 'number') {
        runs.push({ kind: 'footnote', noteId: item.noteId })
      }
    }
  }
  return runs
}

function buildChapterBlocks(ch: BsbChapterData): RenderBlock[] {
  const blocks: RenderBlock[] = []
  let activeSubtitle: Extract<RenderBlock, { kind: 'subtitle' }> | null = null
  let activeProse: Extract<RenderBlock, { kind: 'prose' }> | null = null
  let activePoem: Extract<RenderBlock, { kind: 'poem' }> | null = null

  const flushSubtitle = () => {
    if (activeSubtitle) {
      if (activeSubtitle.runs.length > 0) blocks.push(activeSubtitle)
      activeSubtitle = null
    }
  }

  const flushBodyParagraphs = () => {
    if (activeProse) {
      if (activeProse.verses.length > 0) blocks.push(activeProse)
      activeProse = null
    }
    if (activePoem) {
      if (activePoem.verses.length > 0) blocks.push(activePoem)
      activePoem = null
    }
  }

  const flushParagraphs = () => {
    flushSubtitle()
    flushBodyParagraphs()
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
      const runs = extractSubtitleRuns(item.content)
      const plainText = runs
        .filter((run): run is Extract<VerseRun, { kind: 'text' }> => run.kind === 'text')
        .map((run) => run.text)
        .join('')
        .trim()
      // Suppress orphan Psalter book-range labels ("Psalms 1–41", etc.) whose "Book I–V" headers are omitted upstream.
      if (ch.bookId === 'PSA' && /^Psalms\s+\d+[–-]\d+$/i.test(plainText)) {
        continue
      }
      if (runs.length > 0) blocks.push({ kind: 'subtitle', runs })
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

      const ensureProseSlice = (): VerseSlice => {
        flushSubtitle()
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
          const slice = ensureProseSlice()
          appendRun(slice.runs, rawSub, false)
          skippedFootnote = false
          continue
        }

        if (typeof rawSub === 'object' && rawSub !== null) {
          if ('text' in rawSub) {
            if ('descriptive' in rawSub && rawSub.descriptive) {
              flushBodyParagraphs()
              currentProseSlice = null
              currentPoemSlice = null
              currentPoemLevel = null
              const text = rawSub.text.trim()
              if (text) {
                if (!activeSubtitle) {
                  activeSubtitle = { kind: 'subtitle', runs: [] }
                }
                appendRun(activeSubtitle.runs, text, false)
              }
              skippedFootnote = false
              continue
            }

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
            skippedFootnote = false
            const text = rawSub.heading.trim()
            if (text) blocks.push({ kind: 'subheading', text })
            continue
          }

          if ('lineBreak' in rawSub) {
            flushParagraphs()
            currentProseSlice = null
            currentPoemSlice = null
            currentPoemLevel = null
            skippedFootnote = false
            continue
          }

          if ('noteId' in rawSub && typeof rawSub.noteId === 'number') {
            if (activeSubtitle) {
              activeSubtitle.runs.push({ kind: 'footnote', noteId: rawSub.noteId })
            } else {
              const targetSlice =
                activePoem && currentPoemSlice ? currentPoemSlice : ensureProseSlice()
              targetSlice.runs.push({ kind: 'footnote', noteId: rawSub.noteId })
            }
            skippedFootnote = true
          }
        }
      }
    }
  }

  flushParagraphs()
  return repairChapterRedLetters(blocks)
}

function renderRuns(
  runs: VerseRun[],
  footnoteMarkers: Map<number, string>,
  onFootnoteClick?: (noteId: number) => void,
) {
  return runs.map((run, runIdx) => {
    if (run.kind === 'footnote') {
      const marker = footnoteMarkers.get(run.noteId)
      if (!marker) return null
      if (!onFootnoteClick) {
        return (
          <sup key={runIdx} className="footnote-marker" data-footnote-id={run.noteId}>
            {marker}
          </sup>
        )
      }
      return (
        <button
          key={runIdx}
          type="button"
          className="footnote-marker"
          data-footnote-id={run.noteId}
          aria-label={`View footnote ${marker}`}
          onClick={(e) => {
            e.stopPropagation()
            onFootnoteClick(run.noteId)
          }}
        >
          {marker}
        </button>
      )
    }
    return run.wordsOfJesus ? (
      <span key={runIdx} className="words-of-christ">
        {run.text}
      </span>
    ) : (
      <Fragment key={runIdx}>{run.text}</Fragment>
    )
  })
}

function renderVerseSlices(
  slices: VerseSlice[],
  ch: BsbChapterData,
  footnoteMarkers: Map<number, string>,
  showChapterBookmarkMark: boolean,
  highlightedVerses?: ReadonlySet<string>,
  bookmarkedVerses?: ReadonlySet<string>,
  onFootnoteClick?: (noteId: number) => void,
) {
  const isChapterBookmarked =
    showChapterBookmarkMark && Boolean(bookmarkedVerses?.has(makeBookmarkKey(ch.bookId, ch.chapterNumber)))
  return slices.map((slice, idx) => {
    const isHighlighted = Boolean(
      highlightedVerses?.has(
        makeBibleHighlightKey(ch.bookId, ch.chapterNumber, slice.verseNumber),
      ),
    )
    const isBookmarked =
      slice.isFirstSliceOfVerse &&
      Boolean(bookmarkedVerses?.has(makeBookmarkKey(ch.bookId, ch.chapterNumber, slice.verseNumber)))
    return (
      <Fragment key={`${ch.bookId}-${ch.chapterNumber}-${slice.verseNumber}-${idx}`}>
        {idx > 0 && ' '}
        <span
          className="bible-verse"
          data-book={ch.bookName}
          data-book-id={ch.bookId}
          data-chapter={ch.chapterNumber}
          data-verse={slice.verseNumber}
          data-highlight={isHighlighted ? 'true' : undefined}
        >
        {slice.isFirstSliceOfVerse &&
          (slice.verseNumber === 1 ? (
            <span
              className="chapter-num"
              title={
                isChapterBookmarked ? `${ch.bookName} ${ch.chapterNumber} bookmarked` : undefined
              }
            >
              {isChapterBookmarked && (
                <Bookmark
                  className="chapter-bookmark-mark"
                  aria-label={`${ch.bookName} ${ch.chapterNumber} bookmarked`}
                />
              )}
              {ch.chapterNumber}
            </span>
          ) : (
            <span className="verse-num">{slice.verseNumber}</span>
          ))}
        {isBookmarked && (
          <span className="verse-bookmark-mark" aria-label="Bookmarked" title="Bookmarked">
            <Bookmark className="h-[0.75em] w-[0.75em] fill-current" aria-hidden="true" />
          </span>
        )}
        {renderRuns(slice.runs, footnoteMarkers, onFootnoteClick)}
      </span>
    </Fragment>
    )
  })
}

/** Renders structured BSB chapters with prose, poetry, headings, red-letter text, and verse spans. */
export const BsbPassageContent = memo(function BsbPassageContent({
  passage,
  highlightedVerses,
  bookmarkedVerses,
  onFootnoteClick,
}: BsbPassageContentProps) {
  const distinctBooks = new Set(passage.chapters.map((c) => c.bookId))
  const hasMultipleBooks = distinctBooks.size > 1
  const hasMultipleChapters = passage.chapters.length > 1

  const chapterBlocks = useMemo(
    () =>
      passage.chapters.map((ch) => ({
        ch,
        blocks: buildChapterBlocks(ch),
        footnoteMarkers: getFootnoteMarkerMap(ch.chapter.footnotes ?? []),
      })),
    [passage.chapters],
  )

  return (
    <>
      {chapterBlocks.map(({ ch, blocks, footnoteMarkers }, chapterIdx) => {
        const showBookHeading =
          hasMultipleBooks &&
          (chapterIdx === 0 || chapterBlocks[chapterIdx - 1]?.ch.bookId !== ch.bookId)

        return (
          <Fragment key={`${ch.bookId}-${ch.chapterNumber}`}>
            {showBookHeading && <h2>{ch.bookName}</h2>}
            {blocks.map((block, idx) => {
              const key = `${ch.bookId}-${ch.chapterNumber}-${idx}`
              switch (block.kind) {
                case 'heading':
                  return <h3 key={key}>{block.text}</h3>
                case 'subheading':
                  return <h4 key={key}>{block.text}</h4>
                case 'subtitle':
                  return (
                    <p key={key} className="bible-subtitle">
                      {renderRuns(block.runs, footnoteMarkers, onFootnoteClick)}
                    </p>
                  )
                case 'prose':
                  return (
                    <p key={key}>
                      {renderVerseSlices(
                        block.verses,
                        ch,
                        footnoteMarkers,
                        hasMultipleChapters,
                        highlightedVerses,
                        bookmarkedVerses,
                        onFootnoteClick,
                      )}
                    </p>
                  )
                case 'poem':
                  return (
                    <p key={key} className="bible-poem" data-poem-level={block.level}>
                      {renderVerseSlices(
                        block.verses,
                        ch,
                        footnoteMarkers,
                        hasMultipleChapters,
                        highlightedVerses,
                        bookmarkedVerses,
                        onFootnoteClick,
                      )}
                    </p>
                  )
              }
            })}
          </Fragment>
        )
      })}
    </>
  )
})

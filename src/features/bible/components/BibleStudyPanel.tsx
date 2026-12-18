import { useEffect, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import type { ChapterFootnote } from 'free-use-bible-api'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import {
  getFootnoteMarkerMap,
  parseFootnoteSegments,
} from '@/features/bible/lib/footnoteRefs'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function buildReferenceSearch(
  bookId: string,
  chapter: number,
  verse?: number,
  endVerse?: number,
  referrer?: { bookId?: string; chapter?: number },
) {
  return {
    book: bookId,
    chapter,
    ...(verse !== undefined && verse >= 1 ? { verse } : {}),
    ...(verse !== undefined && endVerse !== undefined && endVerse > verse
      ? { endVerse }
      : {}),
    ...(referrer?.bookId && referrer.chapter !== undefined
      ? {
          fromBook: referrer.bookId,
          fromChapter: referrer.chapter,
        }
      : {}),
  }
}

export interface BibleStudyData {
  bookId?: string
  chapter?: number
  footnotes: ChapterFootnote[]
  loadingChapter: boolean
  highlightedFootnoteId: number | null
  selectedVerses?: number[]
  selectedVerseLabel?: string | null
  onSelectVerse?: (verse: number) => void
  onClearVerseSelection?: () => void
}

interface BibleStudyPanelProps {
  passageTitle: string
  studyData: BibleStudyData
  onNavigateToReference?: () => void
}

/**
 * Scrollable Footnotes tab panel displaying chapter footnotes with linked
 * scripture references, optionally filtered to selected verses in the reader.
 */
export function BibleStudyPanel({
  passageTitle,
  studyData,
  onNavigateToReference,
}: BibleStudyPanelProps) {
  const {
    bookId: sourceBookId,
    chapter: sourceChapter,
    footnotes,
    loadingChapter,
    highlightedFootnoteId,
    selectedVerses,
    selectedVerseLabel,
    onSelectVerse,
    onClearVerseSelection,
  } = studyData
  const listRef = useRef<HTMLUListElement | null>(null)

  // Compute markers against the full chapter list so letters stay matched to inline superscripts.
  const markers = useMemo(() => getFootnoteMarkerMap(footnotes), [footnotes])

  const selectedVerseSet = useMemo(
    () => (selectedVerses && selectedVerses.length > 0 ? new Set(selectedVerses) : null),
    [selectedVerses],
  )

  const visibleFootnotes = useMemo(() => {
    if (!selectedVerseSet) return footnotes
    return footnotes.filter(
      (fn) =>
        (fn.reference !== undefined && selectedVerseSet.has(fn.reference.verse)) ||
        fn.noteId === highlightedFootnoteId,
    )
  }, [footnotes, selectedVerseSet, highlightedFootnoteId])

  useEffect(() => {
    if (highlightedFootnoteId == null) return
    const rafId = window.requestAnimationFrame(() => {
      const target = listRef.current?.querySelector<HTMLElement>(
        `[data-footnote-id="${highlightedFootnoteId}"]`,
      )
      target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [highlightedFootnoteId])

  const scopeLabel = selectedVerseLabel ?? passageTitle

  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 md:px-5">
      {selectedVerseSet && (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2 text-xs">
          <span className="min-w-0 truncate text-muted-foreground">
            Showing <span className="font-medium text-foreground">{scopeLabel}</span>
          </span>
          {onClearVerseSelection && (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                onClearVerseSelection()
              }}
              className="shrink-0 cursor-pointer touch-manipulation text-[11px] font-medium text-primary hover:underline"
            >
              Show all
            </button>
          )}
        </div>
      )}

      {loadingChapter && footnotes.length === 0 ? (
        <LoadingSpinner label="Loading footnotes…" className="py-6" />
      ) : visibleFootnotes.length === 0 ? (
        <p className="py-2 text-xs text-muted-foreground">
          {selectedVerseSet
            ? `No footnotes for ${scopeLabel}.`
            : `No footnotes in ${passageTitle}.`}
        </p>
      ) : (
        <ul ref={listRef} className="divide-y divide-border/40">
          {visibleFootnotes.map((fn) => {
            const marker = markers.get(fn.noteId)
            const segments = parseFootnoteSegments(fn.text)
            const isHighlighted = highlightedFootnoteId === fn.noteId
            const footnoteVerse = fn.reference?.verse

            return (
              <li
                key={fn.noteId}
                data-footnote-id={fn.noteId}
                className={cn(
                  'flex items-baseline gap-2.5 py-2.5 text-[13px] leading-relaxed text-foreground/90 transition-colors',
                  isHighlighted && '-mx-2 rounded-md bg-primary/10 px-2',
                )}
              >
                {footnoteVerse !== undefined && onSelectVerse ? (
                  <button
                    type="button"
                    onClick={() => onSelectVerse(footnoteVerse)}
                    aria-label={`Select verse ${footnoteVerse} in reader`}
                    className="flex w-11 shrink-0 cursor-pointer touch-manipulation items-baseline gap-1 text-left font-sans text-xs tabular-nums transition-colors hover:text-primary"
                  >
                    {marker && (
                      <span className="font-semibold text-primary">{marker}</span>
                    )}
                    <span className="font-medium text-muted-foreground underline decoration-dotted decoration-muted-foreground/45 underline-offset-2 transition-colors hover:text-primary hover:decoration-primary">
                      v.{footnoteVerse}
                    </span>
                  </button>
                ) : (
                  <span className="flex w-11 shrink-0 items-baseline gap-1 font-sans text-xs tabular-nums">
                    {marker && (
                      <span className="font-semibold text-primary">{marker}</span>
                    )}
                    <span className="font-medium text-muted-foreground">
                      {footnoteVerse !== undefined ? `v.${footnoteVerse}` : 'Note'}
                    </span>
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  {segments.map((seg, idx) =>
                    seg.kind === 'ref' ? (
                      <Link
                        key={idx}
                        to="/bible"
                        search={buildReferenceSearch(
                          seg.bookId,
                          seg.chapter,
                          seg.verse,
                          seg.endVerse,
                          {
                            bookId: sourceBookId,
                            chapter: sourceChapter,
                          },
                        )}
                        onClick={() => {
                          hapticTap()
                          onNavigateToReference?.()
                        }}
                        className="font-medium text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:decoration-primary"
                      >
                        {seg.text}
                      </Link>
                    ) : (
                      <span key={idx}>{seg.text}</span>
                    ),
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

import { useEffect, useId, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type {
  ChapterFootnote,
  DatasetChapterVerseReferences,
  ScoredVerseRef,
} from 'free-use-bible-api'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { clampChapter, getBibleBook } from '@/features/bible/data/bibleBooks'
import {
  getFootnoteMarkerMap,
  parseFootnoteSegments,
} from '@/features/bible/lib/footnoteRefs'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const DEFAULT_REFS_PER_VERSE = 4

const SHORT_BOOK_NAMES: Record<string, string> = {
  GEN: 'Gen',
  EXO: 'Exod',
  LEV: 'Lev',
  NUM: 'Num',
  DEU: 'Deut',
  JOS: 'Josh',
  JDG: 'Judg',
  '1SA': '1 Sam',
  '2SA': '2 Sam',
  '1KI': '1 Kgs',
  '2KI': '2 Kgs',
  '1CH': '1 Chr',
  '2CH': '2 Chr',
  NEH: 'Neh',
  EST: 'Esth',
  PSA: 'Ps',
  PRO: 'Prov',
  ECC: 'Eccl',
  SNG: 'Song',
  ISA: 'Isa',
  JER: 'Jer',
  LAM: 'Lam',
  EZK: 'Ezek',
  DAN: 'Dan',
  HOS: 'Hos',
  AMO: 'Amos',
  OBA: 'Obad',
  MIC: 'Mic',
  NAH: 'Nah',
  HAB: 'Hab',
  ZEP: 'Zeph',
  HAG: 'Hag',
  ZEC: 'Zech',
  MAL: 'Mal',
  MAT: 'Matt',
  ROM: 'Rom',
  '1CO': '1 Cor',
  '2CO': '2 Cor',
  GAL: 'Gal',
  EPH: 'Eph',
  PHP: 'Phil',
  COL: 'Col',
  '1TH': '1 Thess',
  '2TH': '2 Thess',
  '1TI': '1 Tim',
  '2TI': '2 Tim',
  TIT: 'Titus',
  PHM: 'Phlm',
  HEB: 'Heb',
  JAS: 'Jas',
  '1PE': '1 Pet',
  '2PE': '2 Pet',
  '1JN': '1 John',
  '2JN': '2 John',
  '3JN': '3 John',
  REV: 'Rev',
}

function formatShortReference(ref: ScoredVerseRef): string {
  const book = getBibleBook(ref.book)
  const label = SHORT_BOOK_NAMES[ref.book] ?? book?.name ?? ref.book
  if (ref.endChapter && ref.endChapter !== ref.chapter) {
    return `${label} ${ref.chapter}:${ref.verse}–${ref.endChapter}:${ref.endVerse ?? ref.verse}`
  }
  if (ref.endVerse && ref.endVerse !== ref.verse) {
    return `${label} ${ref.chapter}:${ref.verse}–${ref.endVerse}`
  }
  return `${label} ${ref.chapter}:${ref.verse}`
}

export interface BibleStudyData {
  footnotes: ChapterFootnote[]
  loadingChapter: boolean
  highlightedFootnoteId: number | null
  crossRefs: DatasetChapterVerseReferences[]
  loadingCrossRefs: boolean
  crossRefsError: boolean
}

interface BibleStudyPanelProps {
  passageTitle: string
  studyData: BibleStudyData
  onNavigateToReference?: () => void
}

/**
 * Scrollable Study tab panel showing compact chapter footnotes and scored
 * cross-references from HelloAO (`open-cross-ref`).
 */
export function BibleStudyPanel({
  passageTitle,
  studyData,
  onNavigateToReference,
}: BibleStudyPanelProps) {
  const {
    footnotes,
    loadingChapter,
    highlightedFootnoteId,
    crossRefs,
    loadingCrossRefs,
    crossRefsError,
  } = studyData
  const footnotesHeadingId = useId()
  const crossRefsHeadingId = useId()
  const listRef = useRef<HTMLUListElement | null>(null)
  const [expandedVerses, setExpandedVerses] = useState<Record<number, boolean>>({})
  const markers = getFootnoteMarkerMap(footnotes)

  useEffect(() => {
    if (highlightedFootnoteId == null || !listRef.current) return
    const target = listRef.current.querySelector<HTMLElement>(
      `[data-footnote-id="${highlightedFootnoteId}"]`,
    )
    target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [highlightedFootnoteId])

  const totalCrossRefs = crossRefs.reduce((sum, entry) => sum + entry.references.length, 0)

  const toggleVerseExpanded = (verse: number) => {
    hapticTap()
    setExpandedVerses((prev) => ({ ...prev, [verse]: !prev[verse] }))
  }

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-3 md:px-5">
      <section aria-labelledby={footnotesHeadingId} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3
            id={footnotesHeadingId}
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Footnotes
          </h3>
          {footnotes.length > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
              {footnotes.length}
            </span>
          )}
        </div>

        {loadingChapter && footnotes.length === 0 ? (
          <LoadingSpinner label="Loading footnotes…" className="py-6" />
        ) : footnotes.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">
            No footnotes in {passageTitle}.
          </p>
        ) : (
          <ul ref={listRef} className="divide-y divide-border/50">
            {footnotes.map((fn) => {
              const marker = markers.get(fn.noteId)
              const segments = parseFootnoteSegments(fn.text)
              const isHighlighted = highlightedFootnoteId === fn.noteId

              return (
                <li
                  key={fn.noteId}
                  data-footnote-id={fn.noteId}
                  className={cn(
                    'py-1.5 text-xs leading-snug text-foreground/90 transition-colors',
                    isHighlighted && '-mx-1.5 rounded bg-primary/10 px-1.5',
                  )}
                >
                  <span className="mr-1.5 inline-flex items-baseline gap-1 font-sans text-[11px] font-semibold text-primary tabular-nums">
                    {marker && <span>{marker}</span>}
                    <span className="text-muted-foreground">
                      {fn.reference ? `v.${fn.reference.verse}` : 'Note'}
                    </span>
                  </span>
                  {segments.map((seg, idx) =>
                    seg.kind === 'ref' ? (
                      <Link
                        key={idx}
                        to="/bible"
                        search={{ book: seg.bookId, chapter: seg.chapter }}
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
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby={crossRefsHeadingId} className="space-y-2 border-t pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3
            id={crossRefsHeadingId}
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Cross References
          </h3>
          {totalCrossRefs > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
              {totalCrossRefs}
            </span>
          )}
        </div>

        {loadingCrossRefs ? (
          <LoadingSpinner label="Loading cross references…" className="py-6" />
        ) : crossRefsError ? (
          <p className="py-2 text-xs text-muted-foreground">
            Could not load cross references for {passageTitle}.
          </p>
        ) : crossRefs.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">
            No cross references listed for {passageTitle}.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border/50">
              {crossRefs.map((entry) => {
                const isExpanded = Boolean(expandedVerses[entry.verse])
                const visibleRefs = isExpanded
                  ? entry.references
                  : entry.references.slice(0, DEFAULT_REFS_PER_VERSE)
                const hiddenCount = entry.references.length - DEFAULT_REFS_PER_VERSE

                return (
                  <li key={entry.verse} className="py-1.5 text-xs leading-snug">
                    <span className="mr-1.5 font-sans text-[11px] font-semibold text-muted-foreground tabular-nums">
                      v.{entry.verse}
                    </span>
                    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      {visibleRefs.map((ref, idx) => {
                        const targetBook = getBibleBook(ref.book)
                        const targetChapter = targetBook
                          ? clampChapter(targetBook, ref.chapter)
                          : ref.chapter
                        return (
                          <Link
                            key={`${ref.book}-${ref.chapter}-${ref.verse}-${ref.endVerse ?? ''}-${idx}`}
                            to="/bible"
                            search={{ book: ref.book, chapter: targetChapter }}
                            onClick={() => {
                              hapticTap()
                              onNavigateToReference?.()
                            }}
                            className="font-medium text-primary underline decoration-primary/35 underline-offset-2 transition-colors hover:decoration-primary"
                          >
                            {formatShortReference(ref)}
                          </Link>
                        )
                      })}
                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleVerseExpanded(entry.verse)}
                          className="cursor-pointer text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {isExpanded ? 'Show less' : `+${hiddenCount} more`}
                        </button>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>

            <p className="pt-1 text-[10px] text-muted-foreground">
              Cross references via{' '}
              <a
                href="https://www.openbible.info/labs/cross-references/"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                OpenBible.info
              </a>{' '}
              · CC BY 4.0
            </p>
          </>
        )}
      </section>
    </div>
  )
}

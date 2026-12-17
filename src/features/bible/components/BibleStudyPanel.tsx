import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import type {
  ChapterFootnote,
  DatasetChapterVerseReferences,
  ScoredVerseRef,
} from 'free-use-bible-api'
import { ChevronDown } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { clampChapter, getBibleBook } from '@/features/bible/data/bibleBooks'
import {
  getFootnoteMarkerMap,
  parseFootnoteSegments,
} from '@/features/bible/lib/footnoteRefs'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const DEFAULT_REFS_PER_VERSE = 4
const FOOTNOTES_OPEN_KEY = 'devo:study_footnotes_open'
const CROSS_REFS_OPEN_KEY = 'devo:study_cross_refs_open'

function readStoredOpenState(storageKey: string, defaultOpen: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === 'true') return true
    if (raw === 'false') return false
    return defaultOpen
  } catch {
    return defaultOpen
  }
}

function writeStoredOpenState(storageKey: string, open: boolean): void {
  try {
    window.localStorage.setItem(storageKey, String(open))
  } catch {
    // Ignore storage quota errors
  }
}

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

function buildReferenceSearch(
  bookId: string,
  chapter: number,
  verse?: number,
  endVerse?: number,
  referrer?: { bookId?: string; chapter?: number; verse?: number },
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
          ...(referrer.verse !== undefined ? { fromVerse: referrer.verse } : {}),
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
  crossRefs: DatasetChapterVerseReferences[]
  loadingCrossRefs: boolean
  crossRefsError: boolean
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

interface StudyAccordionSectionProps {
  title: string
  count: number
  open: boolean
  onToggle: () => void
  className?: string
  children: ReactNode
}

function StudyAccordionSection({
  title,
  count,
  open,
  onToggle,
  className,
  children,
}: StudyAccordionSectionProps) {
  const headingId = useId()
  const contentId = useId()

  return (
    <section aria-labelledby={headingId} className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => {
          hapticTap()
          onToggle()
        }}
        className="flex w-full cursor-pointer touch-manipulation items-center justify-between gap-2 py-1 text-left transition-colors hover:text-foreground"
      >
        <span
          id={headingId}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          {title}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">
          {count > 0 && <span>{count}</span>}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'h-3.5 w-3.5 transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </span>
      </button>

      <div
        id={contentId}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          open
            ? 'grid-rows-[1fr] opacity-100'
            : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden pt-1">{children}</div>
      </div>
    </section>
  )
}

/**
 * Scrollable Study tab panel showing compact collapsible footnotes and scored
 * cross-references from HelloAO (`open-cross-ref`), optionally filtered to
 * selected verses in the reader.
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
    crossRefs,
    loadingCrossRefs,
    crossRefsError,
    selectedVerses,
    selectedVerseLabel,
    onSelectVerse,
    onClearVerseSelection,
  } = studyData
  const listRef = useRef<HTMLUListElement | null>(null)
  const [footnotesOpen, setFootnotesOpen] = useState(() =>
    readStoredOpenState(FOOTNOTES_OPEN_KEY, true),
  )
  const [crossRefsOpen, setCrossRefsOpen] = useState(() =>
    readStoredOpenState(CROSS_REFS_OPEN_KEY, false),
  )
  const [prevHighlightedId, setPrevHighlightedId] = useState<number | null>(
    highlightedFootnoteId,
  )
  const [expandedVerses, setExpandedVerses] = useState<Record<number, boolean>>({})

  const toggleFootnotesOpen = () => {
    setFootnotesOpen((prev) => {
      const next = !prev
      writeStoredOpenState(FOOTNOTES_OPEN_KEY, next)
      return next
    })
  }

  const toggleCrossRefsOpen = () => {
    setCrossRefsOpen((prev) => {
      const next = !prev
      writeStoredOpenState(CROSS_REFS_OPEN_KEY, next)
      return next
    })
  }

  if (highlightedFootnoteId !== prevHighlightedId) {
    setPrevHighlightedId(highlightedFootnoteId)
    if (highlightedFootnoteId != null && !footnotesOpen) {
      setFootnotesOpen(true)
    }
  }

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

  const visibleCrossRefs = useMemo(() => {
    if (!selectedVerseSet) return crossRefs
    return crossRefs.filter((entry) => selectedVerseSet.has(entry.verse))
  }, [crossRefs, selectedVerseSet])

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

  const totalCrossRefs = visibleCrossRefs.reduce(
    (sum, entry) => sum + entry.references.length,
    0,
  )
  const scopeLabel = selectedVerseLabel ?? passageTitle

  const toggleVerseExpanded = (verse: number) => {
    hapticTap()
    setExpandedVerses((prev) => ({ ...prev, [verse]: !prev[verse] }))
  }

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 md:px-5">
      {selectedVerseSet && (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2 text-xs">
          <span className="min-w-0 truncate text-muted-foreground">
            Showing{' '}
            <span className="font-medium text-foreground">{scopeLabel}</span>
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

      <StudyAccordionSection
        title="Footnotes"
        count={visibleFootnotes.length}
        open={footnotesOpen}
        onToggle={toggleFootnotesOpen}
      >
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
                              verse: footnoteVerse,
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
      </StudyAccordionSection>

      <StudyAccordionSection
        title="Cross References"
        count={totalCrossRefs}
        open={crossRefsOpen}
        onToggle={toggleCrossRefsOpen}
        className="border-t pt-2.5"
      >
        {loadingCrossRefs ? (
          <LoadingSpinner label="Loading cross references…" className="py-6" />
        ) : crossRefsError ? (
          <p className="py-2 text-xs text-muted-foreground">
            Could not load cross references for {passageTitle}.
          </p>
        ) : visibleCrossRefs.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">
            {selectedVerseSet
              ? `No cross references for ${scopeLabel}.`
              : `No cross references listed for ${passageTitle}.`}
          </p>
        ) : (
          <ul className="divide-y divide-border/40">
            {visibleCrossRefs.map((entry) => {
              const isExpanded = Boolean(expandedVerses[entry.verse])
              const visibleRefs = isExpanded
                ? entry.references
                : entry.references.slice(0, DEFAULT_REFS_PER_VERSE)
              const hiddenCount = entry.references.length - DEFAULT_REFS_PER_VERSE

              return (
                <li
                  key={entry.verse}
                  className="flex items-baseline gap-2.5 py-2.5"
                >
                  {onSelectVerse ? (
                    <button
                      type="button"
                      onClick={() => onSelectVerse(entry.verse)}
                      aria-label={`Select verse ${entry.verse} in reader`}
                      className="w-9 shrink-0 cursor-pointer touch-manipulation text-left font-sans text-xs font-medium text-muted-foreground underline decoration-dotted decoration-muted-foreground/45 underline-offset-2 tabular-nums transition-colors hover:text-primary hover:decoration-primary"
                    >
                      v.{entry.verse}
                    </button>
                  ) : (
                    <span className="w-9 shrink-0 font-sans text-xs font-medium text-muted-foreground tabular-nums">
                      v.{entry.verse}
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    {visibleRefs.map((ref, idx) => {
                      const targetBook = getBibleBook(ref.book)
                      const targetChapter = targetBook
                        ? clampChapter(targetBook, ref.chapter)
                        : ref.chapter
                      const targetEndVerse =
                        !ref.endChapter || ref.endChapter === ref.chapter
                          ? ref.endVerse
                          : undefined
                      return (
                        <Link
                          key={`${ref.book}-${ref.chapter}-${ref.verse}-${ref.endVerse ?? ''}-${idx}`}
                          to="/bible"
                          search={buildReferenceSearch(
                            ref.book,
                            targetChapter,
                            ref.verse,
                            targetEndVerse,
                            {
                              bookId: sourceBookId,
                              chapter: sourceChapter,
                              verse: entry.verse,
                            },
                          )}
                          onClick={() => {
                            hapticTap()
                            onNavigateToReference?.()
                          }}
                          className="inline-flex items-center rounded-md bg-muted/60 px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
                        >
                          {formatShortReference(ref)}
                        </Link>
                      )
                    })}
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleVerseExpanded(entry.verse)}
                        className="cursor-pointer touch-manipulation px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {isExpanded ? 'Show less' : `+${hiddenCount} more`}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </StudyAccordionSection>
    </div>
  )
}

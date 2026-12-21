import { useEffect, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import {
  buildFootnoteReferenceSearch,
  parseFootnoteSegments,
  type SelectedVerseFootnote,
} from '@/features/bible/lib/footnoteRefs'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface VerseFootnotesListProps {
  footnotes: SelectedVerseFootnote[]
  highlightedFootnoteId?: number | null
  enableReferrerReturn?: boolean
  className?: string
}

/**
 * Scrollable footnote list rendered inside the verse selector drawer when
 * the selected verse(s) have BSB footnotes.
 */
export function VerseFootnotesList({
  footnotes,
  highlightedFootnoteId = null,
  enableReferrerReturn = false,
  className,
}: VerseFootnotesListProps) {
  const listRef = useRef<HTMLUListElement | null>(null)

  const hasMultipleChapters = useMemo(() => {
    const chapters = new Set<string>()
    for (const fn of footnotes) {
      chapters.add(`${fn.bookId}:${fn.chapter}`)
      if (chapters.size > 1) return true
    }
    return false
  }, [footnotes])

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

  if (footnotes.length === 0) return null

  return (
    <div
      className={cn(
        'min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y border-y border-border/50',
        className,
      )}
    >
      <ul ref={listRef} className="divide-y divide-border/40">
        {footnotes.map((fn) => {
          const segments = parseFootnoteSegments(fn.text)
          const isHighlighted = highlightedFootnoteId === fn.noteId
          const verseLabel = hasMultipleChapters ? `${fn.chapter}:${fn.verse}` : `v.${fn.verse}`

          return (
            <li
              key={fn.key}
              data-footnote-id={fn.noteId}
              className={cn(
                'flex items-baseline gap-2 py-2 text-xs leading-relaxed text-foreground/90 transition-colors',
                isHighlighted && 'rounded-md bg-primary/10 px-1.5',
              )}
            >
              <span className="flex w-11 shrink-0 items-baseline gap-1 font-sans text-[11px] tabular-nums">
                {fn.marker && <span className="font-semibold text-primary">{fn.marker}</span>}
                <span className="font-medium text-muted-foreground">{verseLabel}</span>
              </span>
              <div className="min-w-0 flex-1">
                {segments.map((seg, idx) =>
                  seg.kind === 'ref' ? (
                    <Link
                      key={idx}
                      to="/bible"
                      search={buildFootnoteReferenceSearch(
                        seg.bookId,
                        seg.chapter,
                        seg.verse,
                        seg.endVerse,
                        enableReferrerReturn &&
                          (seg.bookId !== fn.bookId || seg.chapter !== fn.chapter)
                          ? { bookId: fn.bookId, chapter: fn.chapter, verse: fn.verse }
                          : undefined,
                      )}
                      onClick={() => hapticTap()}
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
    </div>
  )
}

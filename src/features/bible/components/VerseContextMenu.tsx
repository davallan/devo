import type React from 'react'
import { createPortal } from 'react-dom'
import { Check, Loader2, NotebookPen, TextSelect } from 'lucide-react'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'

interface VerseContextMenuProps {
  verseMenu: { verse: ExtractedVerse; x: number; y: number } | null
  verseMenuRef: React.RefObject<HTMLDivElement | null>
  rangeAnchor: ExtractedVerse | null
  savingQuote: boolean
  addedFeedback: string | null
  onDismissMenu: () => void
  onAddToReflection: () => void
  onStartRangeSelection: () => void
  onCancelRange: () => void
}

export function VerseContextMenu({
  verseMenu,
  verseMenuRef,
  rangeAnchor,
  savingQuote,
  addedFeedback,
  onDismissMenu,
  onAddToReflection,
  onStartRangeSelection,
  onCancelRange,
}: VerseContextMenuProps) {
  return (
    <>
      {verseMenu &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] dark:bg-black/50"
              onClick={onDismissMenu}
              aria-hidden="true"
            />
            <div
              ref={verseMenuRef}
              role="menu"
              aria-label={`Actions for ${verseMenu.verse.reference}`}
              className="fixed z-50 w-72 rounded-xl border border-foreground/15 bg-popover p-2 text-popover-foreground shadow-xl ring-1 ring-black/5 dark:border-white/15 dark:ring-white/10"
              style={{ left: 12, top: 12, visibility: 'hidden' }}
            >
              <div className="mb-1.5 border-b px-2 pb-1.5">
                <p className="text-xs font-semibold text-primary">{verseMenu.verse.reference}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {verseMenu.verse.text}
                </p>
              </div>
              <button
                type="button"
                role="menuitem"
                disabled={savingQuote}
                onClick={onAddToReflection}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50 cursor-pointer"
              >
                {savingQuote ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <NotebookPen className="h-4 w-4 shrink-0 text-primary" />
                )}
                <span>Add quote to today’s reflection</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={savingQuote}
                onClick={onStartRangeSelection}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50 cursor-pointer"
              >
                <TextSelect className="h-4 w-4 shrink-0" />
                <span>Select verse range…</span>
              </button>
            </div>
          </>,
          document.body,
        )}

      {rangeAnchor &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background shadow-xl ring-1 ring-black/10 dark:ring-white/15 sm:bottom-6"
          >
            <span className="whitespace-nowrap">
              Tap end verse (from <strong className="font-semibold">{rangeAnchor.reference}</strong>)
            </span>
            <button
              type="button"
              onClick={onCancelRange}
              className="text-background/75 underline underline-offset-2 hover:text-background cursor-pointer"
            >
              Cancel
            </button>
          </div>,
          document.body,
        )}

      {addedFeedback &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-3.5 py-2 text-xs font-medium text-popover-foreground shadow-md sm:bottom-6"
          >
            <Check className="h-3.5 w-3.5 text-primary" />
            <span>Added {addedFeedback} to today’s reflection</span>
          </div>,
          document.body,
        )}
    </>
  )
}

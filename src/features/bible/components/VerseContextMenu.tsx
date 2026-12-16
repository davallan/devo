import { createPortal } from 'react-dom'
import { Check, Loader2, NotebookPen, StickyNote, X } from 'lucide-react'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { useIsMobile } from '@/hooks/useIsMobile'
import { cn } from '@/lib/utils'

interface VerseContextMenuProps {
  selectedVerse: ExtractedVerse | null
  savingQuote: boolean
  addedFeedback: string | null
  errorMessage?: string | null
  hasFloatingNav?: boolean
  onAddToReflection: () => void
  onAddToMarginNote?: () => void
  onClearSelection: () => void
}

export function VerseContextMenu({
  selectedVerse,
  savingQuote,
  addedFeedback,
  errorMessage,
  hasFloatingNav = true,
  onAddToReflection,
  onAddToMarginNote,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const bottomOffsetClass = hasFloatingNav
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'

  const hintText =
    selectedVerse?.book === 'devo'
      ? 'Tap another sentence to extend range'
      : 'Tap another verse to extend range'

  const actionButtons = (
    <div className="flex shrink-0 items-center gap-2">
      <Button
        type="button"
        variant={onAddToMarginNote ? 'outline' : 'default'}
        size="sm"
        disabled={savingQuote}
        onClick={onAddToReflection}
        className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8 sm:flex-initial"
      >
        {savingQuote ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <NotebookPen className="h-3.5 w-3.5" />
        )}
        <span>{onAddToMarginNote ? 'Reflection' : 'Add to reflection'}</span>
      </Button>
      {onAddToMarginNote && (
        <Button
          type="button"
          size="sm"
          disabled={savingQuote}
          onClick={onAddToMarginNote}
          className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8 sm:flex-initial"
        >
          {savingQuote ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <StickyNote className="h-3.5 w-3.5" />
          )}
          <span>Margin note</span>
        </Button>
      )}
    </div>
  )

  return (
    <>
      {isMobile ? (
        <BottomDrawer
          modal={false}
          open={Boolean(selectedVerse)}
          onOpenChange={(open) => {
            if (!open && !savingQuote) {
              onClearSelection()
            }
          }}
        >
          {selectedVerse && (
            <BottomDrawerContent
              aria-label={`Selected ${selectedVerse.reference}`}
              onInteractOutside={(e) => {
                // Allow tapping another verse/sentence in the passage to extend selection
                const target = e.target as HTMLElement | null
                if (target?.closest('.bible-passage-selectable')) {
                  e.preventDefault()
                }
              }}
            >
              <div className="space-y-3">
                <div className="pr-7">
                  <BottomDrawerTitle className="truncate">
                    {selectedVerse.reference}
                  </BottomDrawerTitle>
                  {errorMessage ? (
                    <p role="alert" className="mt-0.5 text-xs text-destructive">
                      {errorMessage}
                    </p>
                  ) : (
                    <BottomDrawerDescription className="mt-0.5">
                      {hintText}
                    </BottomDrawerDescription>
                  )}
                </div>

                {actionButtons}
              </div>
            </BottomDrawerContent>
          )}
        </BottomDrawer>
      ) : (
        selectedVerse &&
        createPortal(
          <div
            role="region"
            aria-label={`Selected ${selectedVerse.reference}`}
            className="fixed bottom-6 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-xl border border-primary/40 bg-popover/95 px-3 py-2 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-primary">
                {selectedVerse.reference}
              </p>
              {errorMessage ? (
                <p role="alert" className="text-[11px] text-destructive">
                  {errorMessage}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground">{hintText}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {actionButtons}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={savingQuote}
                onClick={onClearSelection}
                aria-label="Cancel selection"
                className="h-8 w-8 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>,
          document.body,
        )
      )}

      {addedFeedback &&
        createPortal(
          <div
            role="status"
            className={cn(
              'fixed left-1/2 z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-3.5 py-2 text-xs font-medium text-popover-foreground shadow-md sm:bottom-6',
              bottomOffsetClass,
            )}
          >
            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">Added {addedFeedback}</span>
          </div>,
          document.body,
        )}
    </>
  )
}

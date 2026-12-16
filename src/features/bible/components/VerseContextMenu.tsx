import { createPortal } from 'react-dom'
import { Check, Feather, HeartHandshake, Loader2, NotebookPen, X } from 'lucide-react'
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
  onAddToReflection?: () => void
  onAddToMarginNote?: () => void
  onCreatePrayer?: () => void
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
  onCreatePrayer,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const bottomOffsetClass = hasFloatingNav
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'

  const hintText =
    selectedVerse?.book === 'devo'
      ? 'Tap sentences to select or deselect'
      : 'Tap verses to select or deselect'

  const actionCount = [onAddToReflection, onAddToMarginNote, onCreatePrayer].filter(Boolean).length

  const actionButtons = (
    <div className="flex shrink-0 items-center gap-2">
      {onCreatePrayer && (
        <Button
          type="button"
          variant={onAddToReflection || onAddToMarginNote ? 'outline' : 'default'}
          size="sm"
          disabled={savingQuote}
          onClick={onCreatePrayer}
          className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8 sm:flex-initial"
        >
          <HeartHandshake className="h-3.5 w-3.5" />
          <span>{actionCount > 1 ? 'Prayer' : 'Create prayer'}</span>
        </Button>
      )}
      {onAddToReflection && (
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
          <span>{actionCount > 1 ? 'Reflection' : 'Add to reflection'}</span>
        </Button>
      )}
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
            <Feather className="h-3.5 w-3.5" />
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
                // Keep the page behind the drawer interactive (scrolling, extending verse range, etc.)
                e.preventDefault()
              }}
              onPointerDownOutside={(e) => {
                e.preventDefault()
              }}
            >
              <div className="space-y-3">
                <div>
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
            className="fixed bottom-6 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-3 rounded-xl border border-primary/40 bg-popover/95 p-3.5 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold leading-snug text-primary">
                  {selectedVerse.reference}
                </p>
                {errorMessage ? (
                  <p role="alert" className="text-xs text-destructive">
                    {errorMessage}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{hintText}</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={savingQuote}
                onClick={onClearSelection}
                aria-label="Cancel selection"
                className="-mr-1 -mt-1 h-7 w-7 shrink-0 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center justify-end gap-2">{actionButtons}</div>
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

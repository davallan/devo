import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, Feather, HeartHandshake, Loader2, NotebookPen, X } from 'lucide-react'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import { VerseFootnotesList } from '@/features/bible/components/VerseFootnotesList'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { collectSelectedVerseFootnotes } from '@/features/bible/lib/footnoteRefs'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { useIsMobile } from '@/hooks/useIsMobile'
import { cn } from '@/lib/utils'

export interface VerseContextReturnTarget {
  label: string
  onReturn: () => void
  onDismiss: () => void
}

interface VerseContextMenuProps {
  selectedVerse: ExtractedVerse | null
  passageData?: BsbPassageResult | null
  highlightedFootnoteId?: number | null
  enableFootnoteReferrerReturn?: boolean
  savingQuote: boolean
  addedFeedback: string | null
  errorMessage?: string | null
  hasFloatingNav?: boolean
  returnTarget?: VerseContextReturnTarget | null
  onAddToReflection?: () => void
  onAddToMarginNote?: () => void
  onCreatePrayer?: () => void
  onClearSelection: () => void
}

export function VerseContextMenu({
  selectedVerse,
  passageData = null,
  highlightedFootnoteId = null,
  enableFootnoteReferrerReturn = false,
  savingQuote,
  addedFeedback,
  errorMessage,
  hasFloatingNav = true,
  returnTarget = null,
  onAddToReflection,
  onAddToMarginNote,
  onCreatePrayer,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const bottomOffsetClass = hasFloatingNav
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'

  const verseFootnotes = useMemo(
    () =>
      selectedVerse && passageData
        ? collectSelectedVerseFootnotes(passageData.chapters, selectedVerse.keys)
        : [],
    [passageData, selectedVerse],
  )

  const actionCount = [onAddToReflection, onAddToMarginNote, onCreatePrayer].filter(Boolean).length

  const hintText =
    actionCount === 0
      ? verseFootnotes.length > 0
        ? 'Footnotes'
        : null
      : selectedVerse?.book === 'devo'
        ? 'Tap sentences to select or deselect'
        : 'Tap verses to select or deselect'

  const actionButtons =
    actionCount > 0 ? (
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
    ) : null

  const isOpen = Boolean(selectedVerse || returnTarget)
  const drawerAriaLabel = selectedVerse
    ? `Selected ${selectedVerse.reference}`
    : returnTarget
      ? `Return to ${returnTarget.label}`
      : 'Verse actions'

  const returnButton = returnTarget && (
    <Button
      type="button"
      variant={selectedVerse ? 'secondary' : 'default'}
      size="sm"
      disabled={savingQuote}
      onClick={returnTarget.onReturn}
      className={cn(
        'gap-1.5 px-3 text-xs',
        selectedVerse ? 'h-9 w-full sm:h-8' : 'h-9 flex-1 sm:h-8 sm:flex-initial',
      )}
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Back to {returnTarget.label}</span>
    </Button>
  )

  return (
    <>
      {isMobile ? (
        <BottomDrawer
          modal={false}
          open={isOpen}
          onOpenChange={(open) => {
            if (!open && !savingQuote) {
              if (selectedVerse) {
                onClearSelection()
              }
              returnTarget?.onDismiss()
            }
          }}
        >
          {isOpen && (
            <BottomDrawerContent
              aria-label={drawerAriaLabel}
              className="flex max-h-[40dvh] flex-col overflow-hidden"
              onInteractOutside={(e) => {
                // Keep the page behind the drawer interactive (scrolling, extending verse range, etc.)
                e.preventDefault()
              }}
              onPointerDownOutside={(e) => {
                e.preventDefault()
              }}
            >
              {selectedVerse ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="shrink-0">
                    <BottomDrawerTitle className="truncate">
                      {selectedVerse.reference}
                    </BottomDrawerTitle>
                    {errorMessage ? (
                      <p role="alert" className="mt-0.5 text-xs text-destructive">
                        {errorMessage}
                      </p>
                    ) : hintText ? (
                      <BottomDrawerDescription className="mt-0.5">
                        {hintText}
                      </BottomDrawerDescription>
                    ) : null}
                  </div>

                  <VerseFootnotesList
                    footnotes={verseFootnotes}
                    highlightedFootnoteId={highlightedFootnoteId}
                    enableReferrerReturn={enableFootnoteReferrerReturn}
                  />

                  {(actionButtons || returnButton) && (
                    <div className="shrink-0 space-y-2">
                      {actionButtons}
                      {returnButton}
                    </div>
                  )}
                </div>
              ) : (
                returnTarget && (
                  <div className="space-y-3">
                    <div>
                      <BottomDrawerTitle className="truncate">
                        From {returnTarget.label}
                      </BottomDrawerTitle>
                      <BottomDrawerDescription className="mt-0.5">
                        Swipe down to dismiss, or tap a verse to select it.
                      </BottomDrawerDescription>
                    </div>
                    <div className="flex items-center gap-2">{returnButton}</div>
                  </div>
                )
              )}
            </BottomDrawerContent>
          )}
        </BottomDrawer>
      ) : (
        isOpen &&
        createPortal(
          <div
            role="region"
            aria-label={drawerAriaLabel}
            className="fixed bottom-6 left-1/2 z-40 flex max-h-[40dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-3 overflow-hidden rounded-xl border border-primary/40 bg-popover/95 p-3.5 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md"
          >
            {selectedVerse ? (
              <>
                <div className="flex shrink-0 items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold leading-snug text-primary">
                      {selectedVerse.reference}
                    </p>
                    {errorMessage ? (
                      <p role="alert" className="text-xs text-destructive">
                        {errorMessage}
                      </p>
                    ) : hintText ? (
                      <p className="text-xs text-muted-foreground">{hintText}</p>
                    ) : null}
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

                <VerseFootnotesList
                  footnotes={verseFootnotes}
                  highlightedFootnoteId={highlightedFootnoteId}
                  enableReferrerReturn={enableFootnoteReferrerReturn}
                />

                {(actionButtons || returnButton) && (
                  <div className="shrink-0 space-y-2">
                    {actionButtons && (
                      <div className="flex items-center justify-end gap-2">{actionButtons}</div>
                    )}
                    {returnButton}
                  </div>
                )}
              </>
            ) : (
              returnTarget && (
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-xs text-muted-foreground">
                    Referenced from{' '}
                    <span className="font-medium text-foreground">{returnTarget.label}</span>
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {returnButton}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={returnTarget.onDismiss}
                      aria-label={`Dismiss return to ${returnTarget.label}`}
                      className="-mr-1 h-7 w-7 shrink-0 text-muted-foreground"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )
            )}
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

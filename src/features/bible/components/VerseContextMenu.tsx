import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  Eraser,
  Feather,
  HeartHandshake,
  Highlighter,
  Loader2,
  NotebookPen,
  Plus,
  X,
} from 'lucide-react'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import { HighlightCategoryDialog } from '@/features/bible/components/HighlightCategoryDialog'
import { VerseFootnotesList } from '@/features/bible/components/VerseFootnotesList'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { collectSelectedVerseFootnotes } from '@/features/bible/lib/footnoteRefs'
import {
  getHighlightSwatchClass,
  type HighlightCategory,
  type HighlightColorKey,
} from '@/features/bible/lib/highlights'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { useIsMobile } from '@/hooks/useIsMobile'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export type SelectedHighlightState =
  | { kind: 'none' }
  | { kind: 'mixed' }
  | { kind: 'default' }
  | { kind: 'category'; categoryId: string }

export interface VerseHighlightControl {
  allowCategories: boolean
  categories: readonly HighlightCategory[]
  activeState: SelectedHighlightState
  onHighlight: (categoryId: string | null) => Promise<void> | void
  onRemoveHighlight: () => Promise<void> | void
  onCreateCategory?: (name: string, color: HighlightColorKey) => Promise<void>
}

export interface VerseBookmarkControl {
  bookmarked: boolean
  /** Exact verse reference that will be bookmarked (always the first verse of a range). */
  reference: string
  onToggle: () => Promise<void> | void
}

export interface VerseContextReturnTarget {
  label: string
  /** Button label when rendered alongside selected verses (defaults to `Back to ${label}`). */
  buttonLabel?: string
  onReturn: () => void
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
  desktopMarginNotesOpen?: boolean
  returnTarget?: VerseContextReturnTarget | null
  highlightControl?: VerseHighlightControl | null
  bookmarkControl?: VerseBookmarkControl | null
  onCopy?: () => void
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
  desktopMarginNotesOpen = false,
  returnTarget = null,
  highlightControl = null,
  bookmarkControl = null,
  onCopy,
  onAddToReflection,
  onAddToMarginNote,
  onCreatePrayer,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const bottomOffsetClass = hasFloatingNav
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'
  const desktopCenterClass = cn(
    'left-1/2 md:transition-[left] md:duration-300 md:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
    desktopMarginNotesOpen &&
      'md:left-[calc(50%-160px-0.625rem)] lg:left-[calc(50%-180px-0.625rem)]',
  )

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

  const highlightBar = highlightControl ? (
    highlightControl.allowCategories ? (
      <div
        role="group"
        aria-label="Highlight selection"
        className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          disabled={savingQuote}
          aria-pressed={highlightControl.activeState.kind === 'default'}
          onClick={() => {
            hapticTap()
            if (highlightControl.activeState.kind === 'default') {
              void highlightControl.onRemoveHighlight()
            } else {
              void highlightControl.onHighlight(null)
            }
          }}
          className={cn(
            'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
            highlightControl.activeState.kind === 'default'
              ? 'border-primary bg-primary/15 font-medium text-foreground'
              : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <span
            aria-hidden="true"
            className={cn('h-2.5 w-2.5 shrink-0 rounded-full', getHighlightSwatchClass('default'))}
          />
          <span>{highlightControl.categories.length > 0 ? 'Default' : 'Highlight'}</span>
        </button>

        {highlightControl.categories.map((cat) => {
          const isActive =
            highlightControl.activeState.kind === 'category' &&
            highlightControl.activeState.categoryId === cat.id
          return (
            <button
              key={cat.id}
              type="button"
              disabled={savingQuote}
              aria-pressed={isActive}
              onClick={() => {
                hapticTap()
                if (isActive) {
                  void highlightControl.onRemoveHighlight()
                } else {
                  void highlightControl.onHighlight(cat.id)
                }
              }}
              className={cn(
                'inline-flex h-7 max-w-[9rem] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
                isActive
                  ? 'border-primary bg-primary/15 font-medium text-foreground'
                  : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn('h-2.5 w-2.5 shrink-0 rounded-full', getHighlightSwatchClass(cat.color))}
              />
              <span className="truncate">{cat.name}</span>
            </button>
          )
        })}

        {highlightControl.activeState.kind !== 'none' && (
          <button
            type="button"
            disabled={savingQuote}
            onClick={() => {
              hapticTap()
              void highlightControl.onRemoveHighlight()
            }}
            aria-label="Remove highlight"
            title="Remove highlight"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/60 px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}

        {highlightControl.onCreateCategory && (
          <button
            type="button"
            disabled={savingQuote}
            onClick={() => {
              hapticTap()
              setCategoryDialogOpen(true)
            }}
            aria-label="New highlight category"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>Category</span>
          </button>
        )}
      </div>
    ) : (
      <div role="group" aria-label="Highlight selection" className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={savingQuote}
          aria-pressed={highlightControl.activeState.kind === 'default'}
          onClick={() => {
            hapticTap()
            if (highlightControl.activeState.kind === 'default') {
              void highlightControl.onRemoveHighlight()
            } else {
              void highlightControl.onHighlight(null)
            }
          }}
          className={cn(
            'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
            highlightControl.activeState.kind === 'default'
              ? 'border-primary bg-primary/15 font-medium text-foreground'
              : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <Highlighter className="h-3 w-3 text-primary" aria-hidden="true" />
          <span>
            {highlightControl.activeState.kind === 'default' ? 'Highlighted' : 'Highlight'}
          </span>
        </button>

        {highlightControl.activeState.kind === 'mixed' && (
          <button
            type="button"
            disabled={savingQuote}
            onClick={() => {
              hapticTap()
              void highlightControl.onRemoveHighlight()
            }}
            aria-label="Remove highlight"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/60 px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>
    )
  ) : null

  const actionButtons =
    actionCount > 0 ? (
      <div className="flex w-full shrink-0 items-center gap-2">
        {onCreatePrayer && (
          <Button
            type="button"
            variant={onAddToReflection || onAddToMarginNote ? 'outline' : 'default'}
            size="sm"
            disabled={savingQuote}
            onClick={onCreatePrayer}
            className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8"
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
            className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8"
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
            className="h-9 flex-1 gap-1.5 px-3 text-xs sm:h-8"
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

  const isOpen = Boolean(selectedVerse)
  const drawerAriaLabel = selectedVerse ? `Selected ${selectedVerse.reference}` : 'Verse actions'

  const returnButtonLabel = returnTarget
    ? (returnTarget.buttonLabel ?? `Back to ${returnTarget.label}`)
    : null

  const returnButton = returnTarget && returnButtonLabel && (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={savingQuote}
      onClick={returnTarget.onReturn}
      className="h-9 w-full gap-1.5 px-3 text-xs sm:h-8"
    >
      <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{returnButtonLabel}</span>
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
              onClearSelection()
            }
          }}
        >
          {selectedVerse && (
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
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="flex shrink-0 items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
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
                  {(bookmarkControl || onCopy) && (
                    <div className="-mr-1 -mt-0.5 flex shrink-0 items-center gap-0.5">
                      {bookmarkControl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={savingQuote}
                          aria-pressed={bookmarkControl.bookmarked}
                          aria-label={
                            bookmarkControl.bookmarked
                              ? `Remove bookmark for ${bookmarkControl.reference}`
                              : `Bookmark ${bookmarkControl.reference}`
                          }
                          title={
                            bookmarkControl.bookmarked
                              ? `Remove bookmark (${bookmarkControl.reference})`
                              : `Bookmark ${bookmarkControl.reference}`
                          }
                          onClick={() => {
                            hapticTap()
                            void bookmarkControl.onToggle()
                          }}
                          className={cn(
                            'h-8 w-8 shrink-0',
                            bookmarkControl.bookmarked
                              ? 'text-primary hover:text-primary'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <Bookmark
                            className={cn(
                              'h-4 w-4',
                              bookmarkControl.bookmarked && 'fill-current',
                            )}
                          />
                        </Button>
                      )}
                      {onCopy && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={savingQuote}
                          onClick={onCopy}
                          aria-label={`Copy ${selectedVerse.reference}`}
                          title="Copy quote"
                          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <VerseFootnotesList
                  footnotes={verseFootnotes}
                  highlightedFootnoteId={highlightedFootnoteId}
                  enableReferrerReturn={enableFootnoteReferrerReturn}
                />

                {(highlightBar || actionButtons || returnButton) && (
                  <div className="shrink-0 space-y-2">
                    {highlightBar}
                    {actionButtons}
                    {returnButton}
                  </div>
                )}
              </div>
            </BottomDrawerContent>
          )}
        </BottomDrawer>
      ) : (
        selectedVerse &&
        createPortal(
          <div
            role="region"
            aria-label={drawerAriaLabel}
            className={cn(
              'fixed bottom-6 z-40 flex max-h-[40dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-3 overflow-hidden rounded-xl border border-primary/40 bg-popover/95 p-3.5 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md',
              desktopCenterClass,
            )}
          >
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
              <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-0.5">
                {bookmarkControl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={savingQuote}
                    aria-pressed={bookmarkControl.bookmarked}
                    aria-label={
                      bookmarkControl.bookmarked
                        ? `Remove bookmark for ${bookmarkControl.reference}`
                        : `Bookmark ${bookmarkControl.reference}`
                    }
                    title={
                      bookmarkControl.bookmarked
                        ? `Remove bookmark (${bookmarkControl.reference})`
                        : `Bookmark ${bookmarkControl.reference}`
                    }
                    onClick={() => {
                      hapticTap()
                      void bookmarkControl.onToggle()
                    }}
                    className={cn(
                      'h-7 w-7',
                      bookmarkControl.bookmarked
                        ? 'text-primary hover:text-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Bookmark
                      className={cn(
                        'h-3.5 w-3.5',
                        bookmarkControl.bookmarked && 'fill-current',
                      )}
                    />
                  </Button>
                )}
                {onCopy && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={savingQuote}
                    onClick={onCopy}
                    aria-label={`Copy ${selectedVerse.reference}`}
                    title="Copy quote"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={savingQuote}
                  onClick={onClearSelection}
                  aria-label="Cancel selection"
                  className="h-7 w-7 text-muted-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <VerseFootnotesList
              footnotes={verseFootnotes}
              highlightedFootnoteId={highlightedFootnoteId}
              enableReferrerReturn={enableFootnoteReferrerReturn}
            />

            {(highlightBar || actionButtons || returnButton) && (
              <div className="shrink-0 space-y-2">
                {highlightBar}
                {actionButtons}
                {returnButton}
              </div>
            )}
          </div>,
          document.body,
        )
      )}

      {highlightControl?.allowCategories && highlightControl.onCreateCategory && (
        <HighlightCategoryDialog
          open={categoryDialogOpen}
          onOpenChange={setCategoryDialogOpen}
          onSave={highlightControl.onCreateCategory}
        />
      )}

      {addedFeedback &&
        createPortal(
          <div
            role="status"
            className={cn(
              'fixed z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-3.5 py-2 text-xs font-medium text-popover-foreground shadow-md sm:bottom-6',
              desktopCenterClass,
              bottomOffsetClass,
            )}
          >
            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">{addedFeedback}</span>
          </div>,
          document.body,
        )}
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Feather,
  HeartHandshake,
  Highlighter,
  Loader2,
  NotebookPen,
  Plus,
  Share2,
  Tag,
  X,
} from 'lucide-react'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import { HighlightTagDialog } from '@/features/bible/components/HighlightTagDialog'
import { VerseFootnotesList } from '@/features/bible/components/VerseFootnotesList'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { collectSelectedVerseFootnotes } from '@/features/bible/lib/footnoteRefs'
import type {
  HighlightTag,
  SelectionHighlightSummary,
} from '@/features/bible/lib/highlights'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { useIsMobile } from '@/hooks/useIsMobile'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface VerseHighlightControl {
  tags: readonly HighlightTag[]
  summary: SelectionHighlightSummary
  onToggleHighlight: () => Promise<void> | void
  onRemoveHighlight: () => Promise<void> | void
  onToggleTag: (tagId: string) => Promise<void> | void
  onCreateTag?: (name: string) => Promise<void>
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
  errorMessage?: string | null
  desktopMarginNotesOpen?: boolean
  returnTarget?: VerseContextReturnTarget | null
  highlightControl?: VerseHighlightControl | null
  bookmarkControl?: VerseBookmarkControl | null
  onCopy?: () => void
  onShare?: () => void
  onOpenInBible?: () => void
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
  errorMessage,
  desktopMarginNotesOpen = false,
  returnTarget = null,
  highlightControl = null,
  bookmarkControl = null,
  onCopy,
  onShare,
  onOpenInBible,
  onAddToReflection,
  onAddToMarginNote,
  onCreatePrayer,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const [tagDialogOpen, setTagDialogOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const isOpen = Boolean(selectedVerse)

  const [prevOpen, setPrevOpen] = useState(isOpen)
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen)
    if (!isOpen && expanded) {
      setExpanded(false)
    }
  }

  const [prevHighlightedFootnoteId, setPrevHighlightedFootnoteId] = useState(highlightedFootnoteId)
  if (prevHighlightedFootnoteId !== highlightedFootnoteId) {
    setPrevHighlightedFootnoteId(highlightedFootnoteId)
    if (highlightedFootnoteId !== null) {
      setExpanded(true)
    }
  }

  // Add bottom reading clearance and reposition toasts on mobile while the drawer is open.
  useEffect(() => {
    if (!isMobile || !isOpen || typeof document === 'undefined') return
    document.body.dataset.verseDrawerOpen = 'true'
    return () => {
      delete document.body.dataset.verseDrawerOpen
    }
  }, [isMobile, isOpen])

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

  const primaryActionsCount = [onAddToReflection, onAddToMarginNote, onCreatePrayer].filter(
    Boolean,
  ).length
  const expandedActionsCount = [
    onAddToReflection,
    onAddToMarginNote,
    onCreatePrayer,
    onOpenInBible,
    onShare,
  ].filter(Boolean).length

  // When highlightControl is absent (e.g. Devotional quotes), show the primary action buttons directly
  // in compact mode; only show expand toggle when there is meaningful secondary content to reveal.
  const showCompactActionRow = !highlightControl && primaryActionsCount > 0
  const hasExpandableContent =
    verseFootnotes.length > 0 ||
    (highlightControl !== null && expandedActionsCount > 0) ||
    (!highlightControl && (Boolean(onShare) || Boolean(onOpenInBible)))

  const isExpanded = hasExpandableContent && expanded

  const renderHighlightChips = (wrapped: boolean) => {
    if (!highlightControl) return null
    return (
      <div
        role="group"
        aria-label="Highlight and tag selection"
        className={cn(
          'flex items-center gap-1.5',
          wrapped
            ? 'flex-wrap'
            : 'overflow-x-auto py-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        )}
      >
        <button
          type="button"
          disabled={savingQuote}
          aria-pressed={highlightControl.summary.highlightState === 'all'}
          onClick={() => {
            hapticTap()
            void highlightControl.onToggleHighlight()
          }}
          className={cn(
            'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors',
            highlightControl.summary.highlightState === 'all'
              ? 'border-primary bg-primary/15 font-medium text-foreground'
              : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <Highlighter className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {highlightControl.summary.highlightState === 'all' ? 'Highlighted' : 'Highlight'}
          </span>
        </button>

        {highlightControl.summary.highlightState === 'partial' && (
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

        {!wrapped && (highlightControl.tags.length > 0 || highlightControl.onCreateTag) && (
          <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        )}

        {highlightControl.tags.map((tag) => {
          const isActive = highlightControl.summary.activeTagIds.has(tag.id)
          return (
            <button
              key={tag.id}
              type="button"
              disabled={savingQuote}
              aria-pressed={isActive}
              onClick={() => {
                hapticTap()
                void highlightControl.onToggleTag(tag.id)
              }}
              className={cn(
                'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors',
                !wrapped && 'max-w-[9rem]',
                isActive
                  ? 'border-primary bg-primary/15 font-medium text-foreground'
                  : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              {isActive ? (
                <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Tag className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
              )}
              <span className="truncate">{tag.name}</span>
            </button>
          )
        })}

        {highlightControl.onCreateTag && (
          <button
            type="button"
            disabled={savingQuote}
            onClick={() => {
              hapticTap()
              setTagDialogOpen(true)
            }}
            aria-label="New tag"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>{wrapped ? 'New tag' : 'Tag'}</span>
          </button>
        )}
      </div>
    )
  }

  const compactActionButtons = showCompactActionRow ? (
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
          <span>{primaryActionsCount > 1 ? 'Prayer' : 'Create prayer'}</span>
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
          <span>{primaryActionsCount > 1 ? 'Reflection' : 'Add to reflection'}</span>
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

  const hasPrimaryExpandedAction = Boolean(onAddToReflection || onAddToMarginNote)
  const primarySpansFullRow = hasPrimaryExpandedAction && expandedActionsCount % 2 === 1

  const expandedActionGrid =
    expandedActionsCount > 0 ? (
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Actions
        </p>
        <div
          className={cn(
            'grid gap-2',
            expandedActionsCount === 1 ? 'grid-cols-1' : 'grid-cols-2',
          )}
        >
          {onAddToReflection && (
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={savingQuote}
              onClick={onAddToReflection}
              className={cn(
                'h-9 gap-1.5 px-3 text-xs sm:h-8',
                primarySpansFullRow && 'col-span-2',
              )}
            >
              {savingQuote ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <NotebookPen className="h-3.5 w-3.5" />
              )}
              <span>Add to reflection</span>
            </Button>
          )}
          {onAddToMarginNote && (
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={savingQuote}
              onClick={onAddToMarginNote}
              className={cn(
                'h-9 gap-1.5 px-3 text-xs sm:h-8',
                primarySpansFullRow && 'col-span-2',
              )}
            >
              {savingQuote ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Feather className="h-3.5 w-3.5" />
              )}
              <span>Add to margin note</span>
            </Button>
          )}
          {onCreatePrayer && (
            <Button
              type="button"
              variant={hasPrimaryExpandedAction ? 'outline' : 'default'}
              size="sm"
              disabled={savingQuote}
              onClick={onCreatePrayer}
              className="h-9 gap-1.5 px-3 text-xs sm:h-8"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>Create prayer</span>
            </Button>
          )}
          {onOpenInBible && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingQuote}
              onClick={onOpenInBible}
              className="h-9 gap-1.5 px-3 text-xs sm:h-8"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Open in Bible</span>
            </Button>
          )}
          {onShare && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingQuote}
              onClick={onShare}
              className="h-9 gap-1.5 px-3 text-xs sm:h-8"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share</span>
            </Button>
          )}
        </div>
      </div>
    ) : null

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

  const renderHeaderUtilityButtons = (compactDesktop: boolean) => {
    const iconBtnSize = compactDesktop ? 'h-7 w-7' : 'h-8 w-8'
    const iconSize = compactDesktop ? 'h-3.5 w-3.5' : 'h-4 w-4'
    return (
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
              iconBtnSize,
              'shrink-0',
              bookmarkControl.bookmarked
                ? 'text-primary hover:text-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Bookmark className={cn(iconSize, bookmarkControl.bookmarked && 'fill-current')} />
          </Button>
        )}
        {onCopy && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={savingQuote}
            onClick={onCopy}
            aria-label={`Copy ${selectedVerse?.reference ?? 'selection'}`}
            title="Copy quote"
            className={cn(iconBtnSize, 'shrink-0 text-muted-foreground hover:text-foreground')}
          >
            <Copy className={iconSize} />
          </Button>
        )}
        {hasExpandableContent && (
          <Button
            type="button"
            variant={isExpanded ? 'secondary' : 'ghost'}
            size="icon"
            disabled={savingQuote}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Show fewer actions' : 'Show more actions'}
            title={isExpanded ? 'Less' : 'More actions'}
            onClick={() => {
              hapticTap()
              setExpanded((prev) => !prev)
            }}
            className={cn(
              iconBtnSize,
              'shrink-0',
              isExpanded ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {isExpanded ? <ChevronDown className={iconSize} /> : <ChevronUp className={iconSize} />}
          </Button>
        )}
        {compactDesktop && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={savingQuote}
            onClick={onClearSelection}
            aria-label="Cancel selection"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    )
  }

  const footnotePill =
    !isExpanded && verseFootnotes.length > 0 ? (
      <button
        type="button"
        onClick={() => {
          hapticTap()
          setExpanded(true)
        }}
        className="inline-flex h-5 shrink-0 cursor-pointer items-center rounded-full bg-primary/12 px-2 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
      >
        {verseFootnotes.length === 1 ? '1 note' : `${verseFootnotes.length} notes`}
      </button>
    ) : null

  const expandedBody = isExpanded ? (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-0.5 touch-pan-y">
      {highlightControl && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Highlight & Tags
            </p>
            {highlightControl.summary.highlightState !== 'none' && (
              <button
                type="button"
                disabled={savingQuote}
                onClick={() => {
                  hapticTap()
                  void highlightControl.onRemoveHighlight()
                }}
                className="cursor-pointer text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                Clear highlight
              </button>
            )}
          </div>
          {renderHighlightChips(true)}
        </div>
      )}

      {expandedActionGrid}

      {verseFootnotes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Footnotes ({verseFootnotes.length})
          </p>
          <VerseFootnotesList
            footnotes={verseFootnotes}
            highlightedFootnoteId={highlightedFootnoteId}
            enableReferrerReturn={enableFootnoteReferrerReturn}
            className="flex-none overflow-visible rounded-lg border border-border/60 bg-muted/25 px-2.5"
          />
        </div>
      )}
    </div>
  ) : null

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
              aria-describedby={undefined}
              expandable={hasExpandableContent}
              expanded={isExpanded}
              onExpandedChange={setExpanded}
              className={cn(
                'flex flex-col overflow-hidden pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] transition-[max-height] duration-200 ease-out motion-reduce:transition-none',
                isExpanded ? 'max-h-[72dvh]' : 'max-h-[34dvh]',
              )}
              onInteractOutside={(e) => {
                // Keep the page behind the drawer interactive (scrolling, extending verse range, etc.)
                e.preventDefault()
              }}
              onPointerDownOutside={(e) => {
                e.preventDefault()
              }}
            >
              <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <BottomDrawerTitle className="truncate">
                      {selectedVerse.reference}
                    </BottomDrawerTitle>
                    {footnotePill}
                  </div>
                  {renderHeaderUtilityButtons(false)}
                </div>

                {errorMessage && (
                  <p role="alert" className="shrink-0 text-xs text-destructive">
                    {errorMessage}
                  </p>
                )}

                {isExpanded ? (
                  expandedBody
                ) : (
                  <>
                    {renderHighlightChips(false)}
                    {compactActionButtons}
                  </>
                )}

                {returnButton && <div className="shrink-0">{returnButton}</div>}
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
              'fixed bottom-6 z-40 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2.5 overflow-hidden rounded-xl border border-primary/40 bg-popover/95 p-3.5 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md transition-[max-height] duration-200 ease-out motion-reduce:transition-none',
              isExpanded ? 'max-h-[65dvh]' : 'max-h-[34dvh]',
              desktopCenterClass,
            )}
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <p className="truncate text-sm font-semibold leading-snug text-primary">
                  {selectedVerse.reference}
                </p>
                {footnotePill}
              </div>
              {renderHeaderUtilityButtons(true)}
            </div>

            {errorMessage && (
              <p role="alert" className="shrink-0 text-xs text-destructive">
                {errorMessage}
              </p>
            )}

            {isExpanded ? (
              expandedBody
            ) : (
              <>
                {renderHighlightChips(false)}
                {compactActionButtons}
              </>
            )}

            {returnButton && <div className="shrink-0">{returnButton}</div>}
          </div>,
          document.body,
        )
      )}

      {highlightControl?.onCreateTag && (
        <HighlightTagDialog
          open={tagDialogOpen}
          onOpenChange={setTagDialogOpen}
          onSave={highlightControl.onCreateTag}
        />
      )}
    </>
  )
}

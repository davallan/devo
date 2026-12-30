import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Eraser,
  Feather,
  HeartHandshake,
  Highlighter,
  Image as ImageIcon,
  Loader2,
  MapPin,
  NotebookPen,
  Plus,
  Search,
  Share2,
  Tag,
  User,
  X,
} from 'lucide-react'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VerseFootnotesList } from '@/features/bible/components/VerseFootnotesList'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { collectSelectedVerseFootnotes } from '@/features/bible/lib/footnoteRefs'
import type {
  HighlightTag,
  SelectionHighlightSummary,
} from '@/features/bible/lib/highlights'
import type { VerseGraphEntityChip } from '@/features/bible/lib/theographicApi'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { useIsMobile } from '@/hooks/useIsMobile'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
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
  verseEntities?: readonly VerseGraphEntityChip[]
  onSelectEntity?: (entity: VerseGraphEntityChip) => void
  onCopy?: () => void
  onShare?: () => void
  onCreateImage?: () => void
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
  verseEntities,
  onSelectEntity,
  onCopy,
  onShare,
  onCreateImage,
  onAddToReflection,
  onAddToMarginNote,
  onCreatePrayer,
  onClearSelection,
}: VerseContextMenuProps) {
  const isMobile = useIsMobile()
  const [tagPickerOpen, setTagPickerOpen] = useState(false)
  const [tagQuery, setTagQuery] = useState('')
  const [creatingTag, setCreatingTag] = useState(false)
  const [tagError, setTagError] = useState<string | null>(null)
  const tagInputRef = useRef<HTMLInputElement | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [revealSelectedFootnotes, setRevealSelectedFootnotes] = useState(false)
  const isOpen = Boolean(selectedVerse)

  const closeTagPicker = () => {
    setTagPickerOpen(false)
    setTagQuery('')
    setTagError(null)
  }

  const [prevOpen, setPrevOpen] = useState(isOpen)
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen)
    if (!isOpen) {
      if (expanded) setExpanded(false)
      if (revealSelectedFootnotes) setRevealSelectedFootnotes(false)
      if (tagPickerOpen) setTagPickerOpen(false)
      if (tagQuery) setTagQuery('')
      if (tagError) setTagError(null)
    }
  }

  const [prevHighlightedFootnoteId, setPrevHighlightedFootnoteId] = useState(highlightedFootnoteId)
  if (prevHighlightedFootnoteId !== highlightedFootnoteId) {
    setPrevHighlightedFootnoteId(highlightedFootnoteId)
    if (highlightedFootnoteId !== null) {
      if (tagPickerOpen) {
        setTagPickerOpen(false)
        setTagQuery('')
        setTagError(null)
      }
      setExpanded(true)
      setRevealSelectedFootnotes(true)
    }
  }

  const hasTagControl = Boolean(
    highlightControl && (highlightControl.tags.length > 0 || highlightControl.onCreateTag),
  )
  const isTagPickerOpen = hasTagControl && tagPickerOpen

  // Focus the tag filter/create input on desktop, or on mobile only when there are no tags yet.
  useEffect(() => {
    if (!isTagPickerOpen) return
    if (isMobile && (highlightControl?.tags.length ?? 0) > 0) return
    const frame = requestAnimationFrame(() => {
      tagInputRef.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [isTagPickerOpen, isMobile, highlightControl?.tags.length])

  // Add bottom reading clearance and reposition toasts on mobile while the drawer is open.
  useEffect(() => {
    if (!isMobile || !isOpen || typeof document === 'undefined') return
    document.body.dataset.verseDrawerOpen = 'true'
    return () => {
      delete document.body.dataset.verseDrawerOpen
    }
  }, [isMobile, isOpen])

  // Reveal hidden footnote markers in selected verses after the user taps footnotes while the drawer is open.
  useEffect(() => {
    if (!isOpen || !revealSelectedFootnotes || typeof document === 'undefined') return
    document.body.dataset.revealSelectedFootnotes = 'true'
    return () => {
      delete document.body.dataset.revealSelectedFootnotes
    }
  }, [isOpen, revealSelectedFootnotes])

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
    onCreateImage,
    onShare,
  ].filter(Boolean).length

  // When highlightControl is absent (e.g. Devotional quotes), show the primary action buttons directly
  // in compact mode; only show expand toggle when there is meaningful secondary content to reveal.
  const showCompactActionRow = !highlightControl && primaryActionsCount > 0
  const hasVerseEntities = Boolean(verseEntities && verseEntities.length > 0 && onSelectEntity)
  const hasExpandableContent =
    verseFootnotes.length > 0 ||
    hasVerseEntities ||
    (highlightControl !== null && expandedActionsCount > 0) ||
    (!highlightControl && Boolean(onShare || onCreateImage))

  const isExpanded = hasExpandableContent && expanded

  const activeTags = useMemo(() => {
    if (!highlightControl) return []
    return highlightControl.tags.filter((tag) => highlightControl.summary.activeTagIds.has(tag.id))
  }, [highlightControl])

  const trimmedTagQuery = tagQuery.trim()
  const normalizedTagQuery = trimmedTagQuery.toLowerCase()

  const filteredTags = useMemo(() => {
    if (!highlightControl) return []
    if (!normalizedTagQuery) return highlightControl.tags
    return highlightControl.tags.filter((tag) =>
      tag.name.toLowerCase().includes(normalizedTagQuery),
    )
  }, [highlightControl, normalizedTagQuery])

  const exactMatchingTag = useMemo(() => {
    if (!highlightControl || !normalizedTagQuery) return null
    return (
      highlightControl.tags.find((tag) => tag.name.trim().toLowerCase() === normalizedTagQuery) ??
      null
    )
  }, [highlightControl, normalizedTagQuery])

  const canCreateFromQuery = Boolean(
    highlightControl?.onCreateTag && trimmedTagQuery.length > 0 && !exactMatchingTag,
  )

  const handleCreateTagFromQuery = async () => {
    if (!highlightControl?.onCreateTag || !trimmedTagQuery || creatingTag || savingQuote) return
    setTagError(null)
    setCreatingTag(true)
    try {
      await highlightControl.onCreateTag(trimmedTagQuery)
      hapticSuccess()
      setTagQuery('')
    } catch {
      setTagError('Could not create tag. Please try again.')
    } finally {
      setCreatingTag(false)
    }
  }

  const handleTagFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!highlightControl || !trimmedTagQuery || creatingTag || savingQuote) return
    if (exactMatchingTag) {
      hapticTap()
      void highlightControl.onToggleTag(exactMatchingTag.id)
      setTagQuery('')
      return
    }
    if (highlightControl.onCreateTag) {
      void handleCreateTagFromQuery()
    }
  }

  const renderHighlightRow = () => {
    if (!highlightControl) return null
    const activeCount = activeTags.length
    const singleActiveTag = activeCount === 1 ? activeTags[0] : null
    const tagsTriggerLabel = singleActiveTag
      ? singleActiveTag.name
      : activeCount > 1
        ? 'Tags'
        : highlightControl.tags.length > 0
          ? 'Tags'
          : 'Add tag'

    return (
      <div
        role="group"
        aria-label="Highlight and tag selection"
        className="flex flex-wrap items-center gap-2 sm:gap-1.5"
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
            'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:px-2.5 sm:text-xs',
            highlightControl.summary.highlightState === 'all'
              ? 'border-primary bg-primary/15 font-medium text-foreground'
              : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <Highlighter className="h-3.5 w-3.5 shrink-0 text-primary sm:h-3 sm:w-3" aria-hidden="true" />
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
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/60 px-3 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:px-2 sm:text-xs"
          >
            <Eraser className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}

        {hasTagControl && (
          <button
            type="button"
            disabled={savingQuote}
            aria-haspopup="dialog"
            aria-expanded={isTagPickerOpen}
            aria-label={
              activeCount === 0
                ? 'Choose tags'
                : activeCount === 1 && singleActiveTag
                  ? `Tag: ${singleActiveTag.name}. Edit tags`
                  : `${activeCount} tags applied. Edit tags`
            }
            onClick={() => {
              hapticTap()
              setTagPickerOpen(true)
            }}
            className={cn(
              'inline-flex h-9 min-w-0 max-w-[9.5rem] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:max-w-[9rem] sm:gap-1 sm:px-2.5 sm:text-xs',
              activeCount > 0
                ? 'border-primary bg-primary/15 font-medium text-foreground'
                : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Tag
              className={cn(
                'h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3',
                activeCount > 0 ? 'text-primary' : 'opacity-70',
              )}
              aria-hidden="true"
            />
            <span className="truncate">{tagsTriggerLabel}</span>
            {activeCount > 1 && (
              <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary/20 px-1 text-[10px] font-semibold leading-none text-primary">
                {activeCount}
              </span>
            )}
            <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60 sm:h-3 sm:w-3" aria-hidden="true" />
          </button>
        )}

        {(bookmarkControl || onCopy) && (
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-1.5">
            {bookmarkControl && (
              <button
                type="button"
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
                  'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-7',
                  bookmarkControl.bookmarked
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Bookmark
                  className={cn('h-4 w-4 sm:h-3.5 sm:w-3.5', bookmarkControl.bookmarked && 'fill-current')}
                  aria-hidden="true"
                />
              </button>
            )}
            {onCopy && (
              <button
                type="button"
                disabled={savingQuote}
                onClick={onCopy}
                aria-label={`Copy ${selectedVerse?.reference ?? 'selection'}`}
                title="Copy quote"
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-background/60 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-7"
              >
                <Copy className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const renderTagPickerHeader = (mobile: boolean) => {
    if (!highlightControl) return null
    const inputPlaceholder = highlightControl.onCreateTag
      ? highlightControl.tags.length > 0
        ? 'Filter or create tag…'
        : 'Create a tag (e.g. Promises)…'
      : 'Filter tags…'

    return (
      <div className="flex shrink-0 flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={creatingTag}
              onClick={() => {
                hapticTap()
                closeTagPicker()
              }}
              aria-label="Back to selection actions"
              className={cn(
                '-ml-1.5 shrink-0 text-muted-foreground hover:text-foreground',
                mobile ? 'h-8 w-8' : 'h-7 w-7',
              )}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            {mobile ? (
              <BottomDrawerTitle className="truncate">Tags</BottomDrawerTitle>
            ) : (
              <p className="truncate text-sm font-semibold leading-snug text-primary">Tags</p>
            )}
            {selectedVerse && (
              <span className="truncate text-xs text-muted-foreground">
                · {selectedVerse.reference}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={creatingTag}
            onClick={() => {
              hapticTap()
              closeTagPicker()
            }}
            className={cn(
              '-mr-1 shrink-0 px-2 text-xs font-medium text-primary hover:text-primary',
              mobile ? 'h-8' : 'h-7',
            )}
          >
            Done
          </Button>
        </div>

        {(highlightControl.tags.length > 0 || highlightControl.onCreateTag) && (
          <form
            autoComplete="off"
            onSubmit={handleTagFormSubmit}
            className="relative flex items-center"
          >
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={tagInputRef}
              type="search"
              inputMode="text"
              enterKeyHint="done"
              value={tagQuery}
              onChange={(e) => {
                setTagQuery(e.target.value)
                if (tagError) setTagError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  if (tagQuery) {
                    setTagQuery('')
                  } else {
                    closeTagPicker()
                  }
                }
              }}
              placeholder={inputPlaceholder}
              maxLength={32}
              autoComplete="off"
              data-1p-ignore="true"
              data-lpignore="true"
              data-bwignore="true"
              data-form-type="other"
              disabled={creatingTag || savingQuote}
              aria-label={inputPlaceholder}
              className="h-9 pl-8 pr-9 text-base sm:h-8 sm:text-xs [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
            />
            {tagQuery && !creatingTag && (
              <button
                type="button"
                onClick={() => {
                  setTagQuery('')
                  setTagError(null)
                  tagInputRef.current?.focus()
                }}
                aria-label="Clear tag search"
                className="absolute right-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
        )}

        {tagError && (
          <p role="alert" className="text-xs text-destructive">
            {tagError}
          </p>
        )}
      </div>
    )
  }

  const tagPickerBody = highlightControl ? (
    <div className="mt-2.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pt-0.5 pr-0.5 touch-pan-y">
      {canCreateFromQuery && (
        <button
          type="button"
          disabled={creatingTag || savingQuote}
          onClick={() => void handleCreateTagFromQuery()}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/8 px-3 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-primary/15 sm:py-1.5 sm:text-xs"
        >
          {creatingTag ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          )}
          <span className="truncate">Create &ldquo;{trimmedTagQuery}&rdquo;</span>
        </button>
      )}

      {filteredTags.length > 0 ? (
        <div
          role="group"
          aria-label="Available tags"
          className="flex flex-wrap items-center gap-2 pb-1 sm:gap-1.5"
        >
          {filteredTags.map((tag) => {
            const isActive = highlightControl.summary.activeTagIds.has(tag.id)
            return (
              <button
                key={tag.id}
                type="button"
                disabled={savingQuote || creatingTag}
                aria-pressed={isActive}
                onClick={() => {
                  hapticTap()
                  void highlightControl.onToggleTag(tag.id)
                }}
                className={cn(
                  'inline-flex h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:gap-1 sm:px-2.5 sm:text-xs',
                  isActive
                    ? 'border-primary bg-primary/15 font-medium text-foreground'
                    : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {isActive ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary sm:h-3 sm:w-3" aria-hidden="true" />
                ) : (
                  <Tag className="h-3.5 w-3.5 shrink-0 opacity-70 sm:h-3 sm:w-3" aria-hidden="true" />
                )}
                <span className="truncate">{tag.name}</span>
              </button>
            )
          })}
        </div>
      ) : !canCreateFromQuery ? (
        <p className="py-3 text-center text-xs text-muted-foreground">
          {highlightControl.tags.length === 0
            ? 'No tags yet. Type a name above to create your first tag.'
            : 'No matching tags.'}
        </p>
      ) : null}
    </div>
  ) : null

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
          {onCreateImage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingQuote}
              onClick={onCreateImage}
              className="h-9 gap-1.5 px-3 text-xs sm:h-8"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Create image</span>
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
    const iconBtnSize = compactDesktop ? 'h-7 w-7' : 'h-9 w-9'
    const iconSize = compactDesktop ? 'h-3.5 w-3.5' : 'h-4 w-4'
    const showUtilityInHeader = !highlightControl
    return (
      <div className="-mr-1 -mt-0.5 flex shrink-0 items-center gap-0.5">
        {showUtilityInHeader && bookmarkControl && (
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
        {showUtilityInHeader && onCopy && (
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
          setRevealSelectedFootnotes(true)
        }}
        className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full bg-primary/12 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {verseFootnotes.length === 1 ? '1 note' : `${verseFootnotes.length} notes`}
      </button>
    ) : null

  const expandedBody = hasExpandableContent ? (
    <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain border-t border-border/60 pt-3 pr-0.5 touch-pan-y">
      {expandedActionGrid}

      {hasVerseEntities && verseEntities && onSelectEntity && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            In This Verse ({verseEntities.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {verseEntities.map((entity) => (
              <button
                key={`${entity.type}:${entity.id}`}
                type="button"
                onClick={() => {
                  hapticTap()
                  onSelectEntity(entity)
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {entity.type === 'people' ? (
                  <User className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                ) : entity.type === 'places' ? (
                  <MapPin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <Calendar className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span className="truncate">{entity.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {verseFootnotes.length > 0 && (
        <div
          className="space-y-1.5"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) return
            if (!revealSelectedFootnotes) {
              hapticTap()
              setRevealSelectedFootnotes(true)
            }
          }}
        >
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

  const mobilePeekSection = selectedVerse ? (
    <div className="flex flex-col gap-2.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <BottomDrawerTitle className="truncate">{selectedVerse.reference}</BottomDrawerTitle>
          {footnotePill}
        </div>
        {renderHeaderUtilityButtons(false)}
      </div>

      {errorMessage && (
        <p role="alert" className="shrink-0 text-xs text-destructive">
          {errorMessage}
        </p>
      )}

      {renderHighlightRow()}
      {compactActionButtons}
      {returnButton && <div className="shrink-0">{returnButton}</div>}
    </div>
  ) : null

  const mobileTagPickerFull = (
    <div className="flex min-h-0 flex-1 flex-col">
      {renderTagPickerHeader(true)}
      {tagPickerBody}
    </div>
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
              aria-label={isTagPickerOpen ? `Tags for ${selectedVerse.reference}` : drawerAriaLabel}
              aria-describedby={undefined}
              expandable={hasExpandableContent}
              expanded={isTagPickerOpen || isExpanded}
              onExpandedChange={(nextExpanded) => {
                if (isTagPickerOpen) {
                  if (!nextExpanded) {
                    closeTagPicker()
                    setExpanded(false)
                  }
                  return
                }
                setExpanded(nextExpanded)
              }}
              peekContent={
                hasExpandableContent
                  ? isTagPickerOpen
                    ? renderTagPickerHeader(true)
                    : mobilePeekSection
                  : undefined
              }
              className={
                hasExpandableContent
                  ? undefined
                  : cn(
                      'flex flex-col overflow-hidden pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))]',
                      isTagPickerOpen ? 'max-h-[65dvh]' : 'max-h-[34dvh]',
                    )
              }
              onInteractOutside={(e) => {
                // Keep the page behind the drawer interactive (scrolling, extending verse range, etc.)
                e.preventDefault()
              }}
              onPointerDownOutside={(e) => {
                e.preventDefault()
              }}
            >
              {hasExpandableContent
                ? isTagPickerOpen
                  ? tagPickerBody
                  : expandedBody
                : isTagPickerOpen
                  ? mobileTagPickerFull
                  : mobilePeekSection}
            </BottomDrawerContent>
          )}
        </BottomDrawer>
      ) : (
        selectedVerse &&
        createPortal(
          <div
            role="region"
            aria-label={isTagPickerOpen ? `Tags for ${selectedVerse.reference}` : drawerAriaLabel}
            className={cn(
              'fixed bottom-6 z-40 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2.5 overflow-hidden rounded-xl border border-primary/40 bg-popover/95 p-3.5 text-popover-foreground shadow-xl ring-1 ring-primary/15 backdrop-blur-md transition-[max-height] duration-200 ease-out motion-reduce:transition-none',
              isTagPickerOpen || isExpanded ? 'max-h-[65dvh]' : 'max-h-[34dvh]',
              desktopCenterClass,
            )}
          >
            {isTagPickerOpen ? (
              <>
                {renderTagPickerHeader(false)}
                {tagPickerBody}
              </>
            ) : (
              <>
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

                {renderHighlightRow()}
                {compactActionButtons}
                {isExpanded && expandedBody}
                {returnButton && <div className="shrink-0">{returnButton}</div>}
              </>
            )}
          </div>,
          document.body,
        )
      )}
    </>
  )
}

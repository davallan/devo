import type React from 'react'
import { useMemo, useState } from 'react'
import { BookOpen, Check, ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  BIBLE_BOOKS,
  type BibleBook,
  NT_BOOKS,
  OT_BOOKS,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface SearchScopePickerProps {
  testament?: Testament
  scopedBook?: BibleBook
  currentBook: BibleBook
  onSelectScope: (next: { testament?: Testament; book?: string }) => void
}

/**
 * Compact scope trigger pill + searchable book/testament picker dialog for Bible search.
 * Replaces the full-width testament bar and makes per-book scoping first-class in both
 * Keyword and Meaning search modes.
 */
export function SearchScopePicker({
  testament,
  scopedBook,
  currentBook,
  onSelectScope,
}: SearchScopePickerProps) {
  const [open, setOpen] = useState(false)
  const [bookFilter, setBookFilter] = useState('')

  const isFiltered = Boolean(scopedBook || testament)
  const triggerLabel = scopedBook
    ? scopedBook.name
    : testament === 'OT'
      ? 'Old Testament'
      : testament === 'NT'
        ? 'New Testament'
        : 'All Books'
  const compactTriggerLabel = scopedBook
    ? scopedBook.name
    : testament === 'OT'
      ? 'OT'
      : testament === 'NT'
        ? 'NT'
        : 'All Books'

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase()
    if (!q) return null
    return BIBLE_BOOKS.filter(
      (b) => b.name.toLowerCase().includes(q) || b.bookId.toLowerCase().includes(q),
    )
  }, [bookFilter])

  const selectAndClose = (next: { testament?: Testament; book?: string }) => {
    hapticTap()
    onSelectScope(next)
    setOpen(false)
    setBookFilter('')
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setBookFilter('')
    }
  }

  const renderBookButton = (book: BibleBook) => {
    const isSelected = scopedBook?.bookId === book.bookId
    return (
      <button
        key={book.bookId}
        type="button"
        onClick={() => selectAndClose({ testament: undefined, book: book.bookId })}
        className={cn(
          'flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors',
          isSelected
            ? 'border-primary/40 bg-primary/12 text-primary'
            : 'border-border/70 bg-background/60 text-foreground hover:bg-accent',
        )}
      >
        <span className="truncate">{book.name}</span>
        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
      </button>
    )
  }

  const renderBookGrid = (books: ReadonlyArray<BibleBook>) => (
    <div
      style={
        {
          '--book-rows-mobile': Math.max(1, Math.ceil(books.length / 2)),
          '--book-rows-sm': Math.max(1, Math.ceil(books.length / 3)),
        } as React.CSSProperties
      }
      className="grid grid-flow-col grid-cols-2 grid-rows-[repeat(var(--book-rows-mobile),minmax(0,1fr))] gap-1.5 sm:grid-cols-3 sm:grid-rows-[repeat(var(--book-rows-sm),minmax(0,1fr))]"
    >
      {books.map(renderBookButton)}
    </div>
  )

  return (
    <>
      <div
        className={cn(
          'inline-flex h-9 min-w-0 max-w-full shrink items-center rounded-lg border text-xs font-medium transition-colors',
          isFiltered
            ? 'border-primary/35 bg-primary/10 text-primary'
            : 'border-border bg-background/80 text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <button
          type="button"
          onClick={() => {
            hapticTap()
            setOpen(true)
          }}
          aria-label={`Search scope: ${triggerLabel}. Change filter`}
          className={cn(
            'inline-flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1 px-2 transition-colors sm:gap-1.5 sm:px-2.5',
            isFiltered ? 'rounded-l-lg hover:bg-primary/10' : 'rounded-lg',
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate sm:hidden">{compactTriggerLabel}</span>
          <span className="hidden max-w-[10rem] truncate sm:inline">{triggerLabel}</span>
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 shrink-0 opacity-70',
              isFiltered && 'hidden sm:inline',
            )}
            aria-hidden="true"
          />
        </button>

        {isFiltered && (
          <button
            type="button"
            aria-label="Clear scope filter"
            onClick={() => {
              hapticTap()
              onSelectScope({ testament: undefined, book: undefined })
            }}
            className="inline-flex h-full shrink-0 cursor-pointer items-center justify-center rounded-r-lg border-l border-primary/25 px-1.5 text-primary/80 transition-colors hover:bg-primary/15 hover:text-primary sm:px-2"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="flex max-h-[82vh] flex-col gap-3 p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-base">Search Scope</DialogTitle>
            <DialogDescription className="text-xs">
              Limit results to a testament or a single book of the Bible.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { label: 'All Books', active: !scopedBook && !testament, next: {} },
                {
                  label: 'Old Testament',
                  active: !scopedBook && testament === 'OT',
                  next: { testament: 'OT' as const },
                },
                {
                  label: 'New Testament',
                  active: !scopedBook && testament === 'NT',
                  next: { testament: 'NT' as const },
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => selectAndClose(opt.next)}
                className={cn(
                  'cursor-pointer rounded-lg border px-2 py-2 text-center text-xs font-medium transition-colors',
                  opt.active
                    ? 'border-primary/40 bg-primary/12 text-primary'
                    : 'border-border bg-muted/40 text-foreground hover:bg-accent',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {scopedBook?.bookId !== currentBook.bookId && (
            <button
              type="button"
              onClick={() => selectAndClose({ testament: undefined, book: currentBook.bookId })}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <span className="flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Current reading book: {currentBook.name}</span>
              </span>
              <span className="text-[11px] text-muted-foreground">Select</span>
            </button>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              placeholder="Filter books…"
              aria-label="Filter Bible books"
              className="h-9 pr-8 pl-8 text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
            />
            {bookFilter && (
              <button
                type="button"
                aria-label="Clear book filter"
                onClick={() => setBookFilter('')}
                className="absolute top-1/2 right-1.5 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
            {filteredBooks ? (
              filteredBooks.length > 0 ? (
                renderBookGrid(filteredBooks)
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No books matched “{bookFilter.trim()}”.
                </p>
              )
            ) : (
              <>
                <div className="space-y-1.5">
                  <p className="px-0.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Old Testament
                  </p>
                  {renderBookGrid(OT_BOOKS)}
                </div>

                <div className="space-y-1.5">
                  <p className="px-0.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    New Testament
                  </p>
                  {renderBookGrid(NT_BOOKS)}
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

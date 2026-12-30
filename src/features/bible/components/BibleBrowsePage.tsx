import type React from 'react'
import { useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { ArrowRight, Bookmark, Clock, Feather, Highlighter, History, Search } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import {
  BIBLE_BOOKS,
  type BibleBook,
  clampChapter,
  getBibleBook,
  NT_BOOKS,
  OT_BOOKS,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const TESTAMENT_OPTIONS: ReadonlyArray<{ value: Testament; label: string }> = [
  { value: 'OT', label: 'Old Testament' },
  { value: 'NT', label: 'New Testament' },
]

export function BibleBrowsePage() {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const search = useSearch({ from: '/bible/browse' })
  const navigate = useNavigate()
  const { isPublicMode } = useAuth()
  const { biblePosition } = usePreferences()
  const bibleGraph = useBibleGraph()
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive

  const currentBook = getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const currentChapter = clampChapter(currentBook, biblePosition.chapter)

  const selectedBook = getBibleBook(search.book) ?? currentBook
  const view: 'books' | 'chapters' =
    search.view === 'chapters' && selectedBook.chapters > 1 ? 'chapters' : 'books'

  const [testament, setTestament] = useState<Testament>(currentBook.testament)
  const [searchQuery, setSearchQuery] = useState('')

  const trimmedQuery = searchQuery.trim()
  const lowerQuery = trimmedQuery.toLowerCase()
  const parsedReference = parseBibleReferenceQuery(searchQuery)
  const bookFilterQuery = parsedReference
    ? parsedReference.book.name.toLowerCase()
    : lowerQuery

  const displayedBooks = trimmedQuery
    ? BIBLE_BOOKS.filter(
        (b) =>
          b.name.toLowerCase().includes(bookFilterQuery) ||
          b.bookId.toLowerCase().includes(bookFilterQuery),
      )
    : testament === 'OT'
      ? OT_BOOKS
      : NT_BOOKS

  const navigateToChapter = (
    book: BibleBook,
    chapter: number,
    verse?: number,
    endVerse?: number,
  ) => {
    hapticTap()
    void navigate({
      to: '/bible',
      search: { book: book.bookId, chapter, verse, endVerse },
    })
    window.scrollTo({ top: 0 })
  }

  const handleBooksBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({
        to: '/bible',
        search: { book: currentBook.bookId, chapter: currentChapter },
      })
      window.scrollTo({ top: 0 })
    }
  }

  const handleChapterBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({
        to: '/bible/browse',
        search: { book: currentBook.bookId, chapter: currentChapter },
        replace: true,
      })
      window.scrollTo({ top: 0 })
    }
  }

  const handleBookClick = (book: BibleBook) => {
    if (book.chapters === 1) {
      navigateToChapter(book, 1)
      return
    }
    hapticTap()
    void navigate({
      to: '/bible/browse',
      search: { book: book.bookId, view: 'chapters' },
    })
    window.scrollTo({ top: 0 })
  }

  if (view === 'chapters') {
    const chapterNumbers = Array.from({ length: selectedBook.chapters }, (_, i) => i + 1)
    return (
      <div className="space-y-4">
        <PageHeader
          title={selectedBook.name}
          subtitle={`${selectedBook.chapters} chapters`}
          onBack={handleChapterBack}
          backLabel={canGoBack ? 'Back' : 'Back to books'}
        />

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-8">
              {chapterNumbers.map((chapterNum) => {
                const isActive =
                  selectedBook.bookId === currentBook.bookId && chapterNum === currentChapter
                return (
                  <button
                    key={chapterNum}
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => navigateToChapter(selectedBook, chapterNum)}
                    className={cn(
                      'flex h-11 cursor-pointer items-center justify-center rounded-lg text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : 'bg-muted/60 text-foreground hover:bg-accent',
                    )}
                  >
                    {chapterNum}
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Books"
        subtitle="Berean Standard Bible"
        onBack={handleBooksBack}
        backLabel={canGoBack ? 'Back' : 'Back to Bible'}
      />

      {!isPublicMode && !trimmedQuery && (
        <div
          className={cn(
            'grid grid-cols-2 gap-2',
            bibleGraphActive ? 'sm:grid-cols-5' : 'sm:grid-cols-4',
          )}
        >
          <Link
            to="/bible/bookmarks"
            onClick={() => hapticTap()}
            className="flex min-h-10 items-center justify-start gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-center sm:gap-1.5 sm:px-2"
          >
            <Bookmark className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">Bookmarks</span>
          </Link>
          <Link
            to="/bible/highlights"
            onClick={() => hapticTap()}
            className="flex min-h-10 items-center justify-start gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-center sm:gap-1.5 sm:px-2"
          >
            <Highlighter className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">Highlights</span>
          </Link>
          <Link
            to="/bible/notes"
            onClick={() => hapticTap()}
            className="flex min-h-10 items-center justify-start gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-center sm:gap-1.5 sm:px-2"
          >
            <Feather className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">Notes</span>
          </Link>
          <Link
            to="/bible/history"
            onClick={() => hapticTap()}
            className="flex min-h-10 items-center justify-start gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-center sm:gap-1.5 sm:px-2"
          >
            <History className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">History</span>
          </Link>
          {bibleGraphActive && (
            <Link
              to="/bible/timeline"
              onClick={() => hapticTap()}
              className="col-span-2 flex min-h-10 items-center justify-start gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1 sm:justify-center sm:gap-1.5 sm:px-2"
            >
              <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">Timeline</span>
            </Link>
          )}
        </div>
      )}

      <div className="space-y-3">
        <SearchInput
          value={searchQuery}
          onValueChange={setSearchQuery}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            if (parsedReference) {
              e.preventDefault()
              navigateToChapter(
                parsedReference.book,
                parsedReference.chapter,
                parsedReference.verse,
                parsedReference.endVerse,
              )
            } else if (displayedBooks.length === 1) {
              e.preventDefault()
              handleBookClick(displayedBooks[0])
            } else if (trimmedQuery) {
              e.preventDefault()
              hapticTap()
              void navigate({ to: '/bible/search', search: { q: trimmedQuery } })
            }
          }}
          placeholder="Filter books, e.g. John 3:16, or search…"
          aria-label="Filter Bible books, jump to a reference, or search Bible text"
        />

        {parsedReference && (
          <button
            type="button"
            onClick={() =>
              navigateToChapter(
                parsedReference.book,
                parsedReference.chapter,
                parsedReference.verse,
                parsedReference.endVerse,
              )
            }
            className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-primary/15 px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/25"
          >
            <span>
              Jump to {parsedReference.book.name} {parsedReference.chapter}
              {parsedReference.verse !== undefined
                ? `:${parsedReference.verse}${
                    parsedReference.endVerse !== undefined ? `–${parsedReference.endVerse}` : ''
                  }`
                : ''}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        )}

        {trimmedQuery && (
          <Link
            to="/bible/search"
            search={{ q: trimmedQuery }}
            onClick={() => hapticTap()}
            className="flex w-full items-center justify-between rounded-lg border border-border/80 bg-card/70 px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">Search Bible text for “{trimmedQuery}”</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        )}

        {!trimmedQuery && (
          <SegmentedControl
            ariaLabel="Testament"
            options={TESTAMENT_OPTIONS}
            value={testament}
            onChange={setTestament}
          />
        )}
      </div>

      <Card>
        <CardContent className="p-3 sm:p-4">
          {displayedBooks.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 py-8 text-center">
              <p className="text-sm text-muted-foreground">No matching books found.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  setSearchQuery('')
                }}
              >
                Clear search
              </Button>
            </div>
          ) : (
            <div
              style={
                {
                  '--book-rows-mobile': Math.max(1, Math.ceil(displayedBooks.length / 2)),
                  '--book-rows-sm': Math.max(1, Math.ceil(displayedBooks.length / 3)),
                } as React.CSSProperties
              }
              className="grid grid-flow-col grid-cols-2 grid-rows-[repeat(var(--book-rows-mobile),minmax(0,1fr))] gap-1.5 sm:grid-cols-3 sm:grid-rows-[repeat(var(--book-rows-sm),minmax(0,1fr))]"
            >
              {displayedBooks.map((book) => {
                const isCurrent = book.bookId === currentBook.bookId
                return (
                  <button
                    key={book.bookId}
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => handleBookClick(book)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isCurrent
                        ? 'bg-primary/15 font-semibold text-primary hover:bg-primary/25'
                        : 'text-foreground hover:bg-accent',
                    )}
                  >
                    <span className="truncate">{book.name}</span>
                    <span className="ml-2 shrink-0 text-xs tabular-nums opacity-60">
                      {book.chapters}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

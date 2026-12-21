import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { ArrowRight, BookOpen, Loader2, Search, X } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { usePreferences } from '@/contexts/preferences-context'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'
import {
  BIBLE_BOOKS,
  clampChapter,
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { useBibleSearchQuery } from '@/features/bible/hooks/useBibleSearch'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { splitHighlightSegments } from '@/features/bible/lib/bibleSearchEngine'
import { hapticTap } from '@/lib/haptics'

type TestamentFilter = 'all' | Testament

const TESTAMENT_FILTER_OPTIONS: ReadonlyArray<SegmentedControlOption<TestamentFilter>> = [
  { value: 'all', label: 'All' },
  { value: 'OT', label: 'Old Testament' },
  { value: 'NT', label: 'New Testament' },
]

const EXAMPLE_QUERIES = [
  '"poor in spirit"',
  'shepherd',
  'peace heart',
  'John 3:16',
] as const

const PAGE_SIZE = 50

export function BibleSearchPage() {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const navigate = useNavigate()
  const search = useSearch({ from: '/bible/search' })
  const { biblePosition } = usePreferences()
  const { isReady, isLoadingMeta } = useOfflineBible()

  const currentBook = getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const currentChapter = clampChapter(currentBook, biblePosition.chapter)

  const urlQ = search.q ?? ''
  const [queryInput, setQueryInput] = useState(urlQ)
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ)
  const [lastSyncedUrlQ, setLastSyncedUrlQ] = useState<string | null>(null)
  if (urlQ !== prevUrlQ) {
    setPrevUrlQ(urlQ)
    if (urlQ !== lastSyncedUrlQ) {
      setQueryInput(urlQ)
    }
  }

  const [limit, setLimit] = useState(PAGE_SIZE)
  const testamentFilter: TestamentFilter = search.testament ?? 'all'
  const scopedBook = getBibleBook(search.book)

  const filterKey = `${queryInput.trim()}|${testamentFilter}|${scopedBook?.bookId ?? ''}`
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey)
    setLimit(PAGE_SIZE)
  }

  // Sync URL query param smoothly so Back from a verse restores exact search state
  useEffect(() => {
    const trimmed = queryInput.trim()
    const currentUrlQ = urlQ.trim()
    if (trimmed === currentUrlQ) return
    const timer = window.setTimeout(() => {
      setLastSyncedUrlQ(trimmed)
      void navigate({
        to: '/bible/search',
        search: {
          q: trimmed || undefined,
          testament: search.testament,
          book: search.book,
        },
        replace: true,
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [queryInput, urlQ, search.testament, search.book, navigate])

  const parsedReference = useMemo(() => parseBibleReferenceQuery(queryInput), [queryInput])

  const searchQuery = useBibleSearchQuery(
    queryInput,
    {
      testament: scopedBook ? undefined : testamentFilter === 'all' ? undefined : testamentFilter,
      bookId: scopedBook?.bookId,
      limit,
    },
    isReady,
  )

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({
        to: '/bible',
        search: { book: currentBook.bookId, chapter: currentChapter },
      })
    }
  }

  const activeSearchReferrer = queryInput.trim()
    ? {
        fromSearch: queryInput.trim(),
        ...(search.testament ? { fromSearchTestament: search.testament } : {}),
        ...(search.book ? { fromSearchBook: search.book } : {}),
      }
    : {}

  const jumpToReference = (ref: NonNullable<typeof parsedReference>) => {
    hapticTap()
    void navigate({
      to: '/bible',
      search: {
        book: ref.book.bookId,
        chapter: ref.chapter,
        verse: ref.verse,
        endVerse: ref.endVerse,
        ...activeSearchReferrer,
      },
    })
    window.scrollTo({ top: 0 })
  }

  const updateFilters = (patch: { testament?: Testament; book?: string }) => {
    const trimmed = queryInput.trim()
    setLastSyncedUrlQ(trimmed)
    void navigate({
      to: '/bible/search',
      search: {
        q: trimmed || undefined,
        testament: patch.testament,
        book: patch.book,
      },
      replace: true,
    })
  }

  const trimmedQuery = queryInput.trim()
  const response = searchQuery.data
  const results = response?.results ?? []
  const referenceLabel = parsedReference
    ? `${parsedReference.book.name} ${parsedReference.chapter}${
        parsedReference.verse !== undefined
          ? `:${parsedReference.verse}${
              parsedReference.endVerse !== undefined ? `–${parsedReference.endVerse}` : ''
            }`
          : ''
      }`
    : null

  return (
    <div className="space-y-4">
      <PageHeader
        title="Search Bible"
        subtitle="Berean Standard Bible"
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : `Back to ${currentBook.name} ${currentChapter}`}
        actions={
          <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
            <Link to="/bible/browse">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Books</span>
            </Link>
          </Button>
        }
      />

      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && parsedReference && !isReady) {
                e.preventDefault()
                jumpToReference(parsedReference)
              }
            }}
            placeholder='Search words, "exact phrase", or John 3:16…'
            aria-label="Search Bible text or jump to a verse reference"
            className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {queryInput && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                hapticTap()
                setQueryInput('')
              }}
              className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {parsedReference && referenceLabel && (
          <button
            type="button"
            onClick={() => jumpToReference(parsedReference)}
            className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-primary/15 px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/25"
          >
            <span>Jump to {referenceLabel}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        )}

        {isReady && (
          <div className="space-y-2">
            <SegmentedControl
              ariaLabel="Testament scope"
              options={TESTAMENT_FILTER_OPTIONS}
              value={testamentFilter}
              onChange={(next) =>
                updateFilters({
                  testament: next === 'all' ? undefined : next,
                  book: undefined,
                })
              }
            />

            {scopedBook && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    updateFilters({
                      testament: search.testament,
                      book: undefined,
                    })
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <span>Book: {scopedBook.name}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {isLoadingMeta ? (
        <Card>
          <CardContent className="py-10">
            <LoadingSpinner label="Checking offline Bible…" />
          </CardContent>
        </Card>
      ) : !isReady ? (
        <Card>
          <CardContent className="p-4 sm:p-5">
            <OfflineBibleControls compact />
          </CardContent>
        </Card>
      ) : !trimmedQuery ? (
        <Card>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <p className="text-sm text-muted-foreground">
              Search the entire Berean Standard Bible offline. Use quotes for exact phrases or enter
              a reference like <span className="font-medium text-foreground">John 3:16</span>.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_QUERIES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setQueryInput(example)
                  }}
                  className="cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {example}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : searchQuery.isPending ? (
        <Card>
          <CardContent className="py-10">
            <LoadingSpinner label="Searching…" />
          </CardContent>
        </Card>
      ) : searchQuery.isError ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p role="alert" className="text-sm text-destructive">
              Could not run offline Bible search. Please try again.
            </p>
          </CardContent>
        </Card>
      ) : results.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No verses matched <span className="font-medium text-foreground">“{trimmedQuery}”</span>
              {scopedBook
                ? ` in ${scopedBook.name}`
                : testamentFilter === 'OT'
                  ? ' in the Old Testament'
                  : testamentFilter === 'NT'
                    ? ' in the New Testament'
                    : ''}
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {response
                ? `${response.totalCount.toLocaleString()}${response.totalCapped ? '+' : ''} ${
                    response.totalCount === 1 && !response.totalCapped ? 'verse' : 'verses'
                  }`
                : null}
            </span>
            <div className="flex items-center gap-2">
              {response?.usedPrefixMatch && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                  Prefix match
                </span>
              )}
              {searchQuery.isFetching && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-label="Updating results" />
              )}
            </div>
          </div>

          <Card>
            <div className="divide-y divide-border">
              {results.map((match) => {
                const segments = splitHighlightSegments(
                  match.text,
                  response?.highlightTerms ?? [],
                  response?.usedPrefixMatch ?? false,
                )
                return (
                  <Link
                    key={match.id}
                    to="/bible"
                    search={{
                      book: match.bookId,
                      chapter: match.chapter,
                      verse: match.verse,
                      ...activeSearchReferrer,
                    }}
                    onClick={() => hapticTap()}
                    className="block space-y-1 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40 sm:px-5"
                  >
                    <span className="block font-serif text-sm font-semibold text-primary">
                      {match.ref}
                    </span>
                    <p className="font-reading reading-size leading-relaxed text-foreground">
                      {segments.map((seg, idx) =>
                        seg.highlight ? (
                          <mark
                            key={idx}
                            className="rounded-xs bg-primary/20 px-0.5 font-medium text-foreground"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={idx}>{seg.text}</span>
                        ),
                      )}
                    </p>
                  </Link>
                )
              })}
            </div>
          </Card>

          {response?.hasMore && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  setLimit((prev) => prev + PAGE_SIZE)
                }}
              >
                Show more results
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

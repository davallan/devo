import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { ArrowRight, BookOpen, Clock, Loader2, RefreshCw, Search, Sparkles, X } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { usePreferences } from '@/contexts/preferences-context'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import { SemanticBibleControls } from '@/features/bible/components/SemanticBibleControls'
import { StrongsControls } from '@/features/bible/components/StrongsControls'
import {
  BIBLE_BOOKS,
  clampChapter,
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { useBibleSearchQuery } from '@/features/bible/hooks/useBibleSearch'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { useSemanticBibleSearchQuery } from '@/features/bible/hooks/useSemanticBibleSearch'
import { useStrongsConcordance } from '@/features/bible/hooks/useStrongsConcordance'
import { splitHighlightSegments } from '@/features/bible/lib/bibleSearchEngine'
import { parseStrongsCodesFromQuery } from '@/features/bible/lib/bibleSearchTokenizer'
import {
  clearRecentBibleSearches,
  loadRecentBibleSearches,
  type RecentBibleSearch,
  saveRecentBibleSearch,
} from '@/features/bible/lib/recentSearches'
import { hapticTap } from '@/lib/haptics'

type TestamentFilter = 'all' | Testament
type SearchMode = 'keyword' | 'semantic'

const SEARCH_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<SearchMode>> = [
  { value: 'keyword', label: 'Keyword', icon: Search },
  { value: 'semantic', label: 'Meaning', icon: Sparkles },
]

const EXAMPLE_QUERIES = [
  '"poor in spirit"',
  'shepherd',
  'peace heart',
  'John 3:16',
] as const

const SEMANTIC_EXAMPLE_QUERIES = [
  'peace in anxiety',
  'forgiving others',
  'strength when weary',
  'how to pray',
] as const

const PAGE_SIZE = 50
const SEMANTIC_PAGE_SIZE = 25
const SEMANTIC_MAX_RESULTS = 60

export function BibleSearchPage() {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const navigate = useNavigate()
  const search = useSearch({ from: '/bible/search' })
  const { biblePosition } = usePreferences()
  const { isReady, isLoadingMeta } = useOfflineBible()
  const semantic = useSemanticBible()
  const strongs = useStrongsConcordance()

  const searchMode: SearchMode = search.mode === 'semantic' ? 'semantic' : 'keyword'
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
  const [semanticLimit, setSemanticLimit] = useState(SEMANTIC_PAGE_SIZE)
  const [recentSearches, setRecentSearches] = useState<RecentBibleSearch[]>(() =>
    loadRecentBibleSearches(),
  )
  const testamentFilter: TestamentFilter = search.testament ?? 'all'
  const scopedBook = getBibleBook(search.book)

  const recordRecentSearch = (query: string, mode: SearchMode) => {
    const trimmed = query.trim()
    if (trimmed.length < 2) return
    setRecentSearches(saveRecentBibleSearch(trimmed, mode))
  }

  const filterKey = `${searchMode}|${queryInput.trim()}|${testamentFilter}|${scopedBook?.bookId ?? ''}`
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey)
    setLimit(PAGE_SIZE)
    setSemanticLimit(SEMANTIC_PAGE_SIZE)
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
          mode: search.mode,
          testament: search.testament,
          book: search.book,
        },
        replace: true,
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [queryInput, urlQ, search.mode, search.testament, search.book, navigate])

  // Pre-warm the semantic worker when entering Meaning mode with a downloaded index
  const {
    isDownloaded: isSemanticDownloaded,
    engineReady: isSemanticEngineReady,
    isBusy: isSemanticBusy,
    warmEngine: warmSemanticEngine,
  } = semantic
  const semanticError = semantic.sync.error
  useEffect(() => {
    if (
      searchMode === 'semantic' &&
      isReady &&
      isSemanticDownloaded &&
      !isSemanticEngineReady &&
      !isSemanticBusy &&
      !semanticError
    ) {
      void warmSemanticEngine()
    }
  }, [
    searchMode,
    isReady,
    isSemanticDownloaded,
    isSemanticEngineReady,
    isSemanticBusy,
    semanticError,
    warmSemanticEngine,
  ])

  const parsedReference = useMemo(() => parseBibleReferenceQuery(queryInput), [queryInput])
  const strongsQueryCodes = useMemo(() => parseStrongsCodesFromQuery(queryInput), [queryInput])
  const needsStrongsAddon =
    searchMode === 'keyword' && strongsQueryCodes.length > 0 && !strongs.isReady
  const scopeTestament = scopedBook
    ? undefined
    : testamentFilter === 'all'
      ? undefined
      : testamentFilter

  const searchQuery = useBibleSearchQuery(
    queryInput,
    {
      testament: scopeTestament,
      bookId: scopedBook?.bookId,
      limit,
    },
    isReady && searchMode === 'keyword' && !needsStrongsAddon,
  )

  const semanticSearchQuery = useSemanticBibleSearchQuery(
    queryInput,
    {
      testament: scopeTestament,
      bookId: scopedBook?.bookId,
      limit: semanticLimit,
    },
    isReady && searchMode === 'semantic' && isSemanticDownloaded,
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
        ...(searchMode === 'semantic' ? { fromSearchMode: 'semantic' as const } : {}),
        ...(search.testament ? { fromSearchTestament: search.testament } : {}),
        ...(search.book ? { fromSearchBook: search.book } : {}),
      }
    : {}

  const jumpToReference = (ref: NonNullable<typeof parsedReference>) => {
    hapticTap()
    recordRecentSearch(queryInput, searchMode)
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

  const updateFilters = (patch: {
    mode?: SearchMode
    testament?: Testament
    book?: string
  }) => {
    const trimmed = queryInput.trim()
    setLastSyncedUrlQ(trimmed)
    const nextMode = 'mode' in patch ? patch.mode : search.mode
    void navigate({
      to: '/bible/search',
      search: {
        q: trimmed || undefined,
        mode: nextMode === 'semantic' ? 'semantic' : undefined,
        testament: patch.testament,
        book: patch.book,
      },
      replace: true,
    })
  }

  const trimmedQuery = queryInput.trim()
  const response = searchQuery.data
  const results = response?.results ?? []
  const semanticResponse = semanticSearchQuery.data
  const semanticResults = semanticResponse?.results ?? []
  const referenceLabel = parsedReference
    ? `${parsedReference.book.name} ${parsedReference.chapter}${
        parsedReference.verse !== undefined
          ? `:${parsedReference.verse}${
              parsedReference.endVerse !== undefined ? `–${parsedReference.endVerse}` : ''
            }`
          : ''
      }`
    : null

  const scopeSuffix = scopedBook
    ? ` in ${scopedBook.name}`
    : testamentFilter === 'OT'
      ? ' in the Old Testament'
      : testamentFilter === 'NT'
        ? ' in the New Testament'
        : ''

  const semanticPendingLabel = semantic.isWarming
    ? 'Warming on-device search…'
    : 'Searching by meaning…'

  const renderRecentSearchesSection = () => {
    if (recentSearches.length === 0) return null
    return (
      <div className="space-y-2 border-t border-border/60 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recent</span>
          </span>
          <button
            type="button"
            onClick={() => {
              hapticTap()
              setRecentSearches(clearRecentBibleSearches())
            }}
            className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Clear
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {recentSearches.map((item) => (
            <button
              key={`${item.mode}:${item.query}`}
              type="button"
              onClick={() => {
                hapticTap()
                setQueryInput(item.query)
                if (item.mode !== searchMode) {
                  updateFilters({
                    mode: item.mode,
                    testament: search.testament,
                    book: search.book,
                  })
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              {item.mode === 'semantic' && (
                <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
              )}
              <span>{item.query}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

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
          {searchMode === 'semantic' ? (
            <Sparkles className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary" />
          ) : (
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          )}
          <Input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (parsedReference && !isReady) {
                  e.preventDefault()
                  jumpToReference(parsedReference)
                } else if (queryInput.trim().length >= 2) {
                  recordRecentSearch(queryInput, searchMode)
                }
              }
            }}
            placeholder={
              searchMode === 'semantic'
                ? 'Search by topic…'
                : 'Search by keyword…'
            }
            aria-label={
              searchMode === 'semantic'
                ? 'Search Bible passages by meaning or topic'
                : 'Search Bible text or jump to a verse reference'
            }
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

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            layout="inline"
            ariaLabel="Search mode"
            options={SEARCH_MODE_OPTIONS}
            value={searchMode}
            onChange={(next) =>
              updateFilters({
                mode: next,
                testament: search.testament,
                book: search.book,
              })
            }
          />

          {isReady && (searchMode === 'keyword' || isSemanticDownloaded) && (
            <SearchScopePicker
              testament={search.testament}
              scopedBook={scopedBook}
              currentBook={currentBook}
              onSelectScope={(next) =>
                updateFilters({
                  testament: next.testament,
                  book: next.book,
                })
              }
            />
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

        {isReady && searchMode === 'semantic' && isSemanticDownloaded && semantic.needsUpdate && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/8 px-3 py-2 text-xs">
            <span className="text-foreground">
              An improved semantic index is available for better search accuracy.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 shrink-0 px-2.5 text-xs"
              onClick={() => {
                hapticTap()
                void semantic.rebuildIndex()
              }}
            >
              <RefreshCw className="h-3 w-3" />
              Update
            </Button>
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
      ) : searchMode === 'semantic' ? (
        semantic.isLoadingSummary ? (
          <Card>
            <CardContent className="py-10">
              <LoadingSpinner label="Checking semantic search…" />
            </CardContent>
          </Card>
        ) : !isSemanticDownloaded ? (
          <Card>
            <CardContent className="p-4 sm:p-5">
              <SemanticBibleControls offlineBibleReady compact />
            </CardContent>
          </Card>
        ) : !trimmedQuery ? (
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              <p className="text-sm text-muted-foreground">
                Find passages by topic, theme, or question—even when they do not share your exact
                words. Runs privately and offline on your device.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SEMANTIC_EXAMPLE_QUERIES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      setQueryInput(example)
                      recordRecentSearch(example, 'semantic')
                    }}
                    className="cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    {example}
                  </button>
                ))}
              </div>
              {renderRecentSearchesSection()}
              {isSemanticBusy && (
                <div className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                  <span>{semanticPendingLabel}</span>
                </div>
              )}
            </CardContent>
          </Card>
        ) : trimmedQuery.length < 3 ? (
          <Card>
            <CardContent className="py-8 text-center">
              <p className="text-sm text-muted-foreground">
                Enter at least 3 characters to search by meaning.
              </p>
            </CardContent>
          </Card>
        ) : semanticSearchQuery.isPending ? (
          <Card>
            <CardContent className="py-10">
              <LoadingSpinner label={semanticPendingLabel} />
            </CardContent>
          </Card>
        ) : semanticSearchQuery.isError ? (
          <Card>
            <CardContent className="py-8 text-center">
              <p role="alert" className="text-sm text-destructive">
                {semanticSearchQuery.error instanceof Error
                  ? semanticSearchQuery.error.message
                  : 'Could not run on-device meaning search. Please try again.'}
              </p>
            </CardContent>
          </Card>
        ) : semanticResults.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No close passages found for{' '}
                <span className="font-medium text-foreground">“{trimmedQuery}”</span>
                {scopeSuffix}.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {semanticResults.length} {semanticResults.length === 1 ? 'passage' : 'passages'}
                {semanticResponse
                  ? ` · ${semanticResponse.elapsedMs} ms · ${
                      semanticResponse.backend === 'webgpu' ? 'WebGPU' : 'WASM'
                    }`
                  : ''}
              </span>
              <div className="flex items-center gap-2">
                {semanticSearchQuery.isFetching && (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-primary"
                    aria-label="Updating semantic results"
                  />
                )}
              </div>
            </div>

            <Card>
              <div className="divide-y divide-border">
                {semanticResults.map((match) => (
                  <Link
                    key={match.id}
                    to="/bible"
                    search={{
                      book: match.bookId,
                      chapter: match.chapter,
                      verse: match.startVerse,
                      ...(match.endVerse > match.startVerse ? { endVerse: match.endVerse } : {}),
                      ...activeSearchReferrer,
                    }}
                    onClick={() => {
                      hapticTap()
                      recordRecentSearch(trimmedQuery, 'semantic')
                    }}
                    className="block space-y-1 px-4 py-3.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40 sm:px-5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0 flex items-baseline gap-1.5">
                        <span className="shrink-0 font-serif text-sm font-semibold text-primary">
                          {match.ref}
                        </span>
                        {match.heading && (
                          <span className="truncate text-xs text-muted-foreground">
                            · {match.heading}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {Math.round(match.score * 100)}% match
                      </span>
                    </div>
                    <p className="font-reading reading-size leading-relaxed text-foreground">
                      {match.text}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>

            {semanticResults.length >= semanticLimit && semanticLimit < SEMANTIC_MAX_RESULTS && (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    setSemanticLimit((prev) => Math.min(prev + SEMANTIC_PAGE_SIZE, SEMANTIC_MAX_RESULTS))
                  }}
                >
                  Show more results
                </Button>
              </div>
            )}
          </div>
        )
      ) : !trimmedQuery ? (
        <Card>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <p className="text-sm text-muted-foreground">
              Search the entire Berean Standard Bible offline. Use quotes for exact phrases
              {strongs.isReady ? ', Strong’s codes like ' : ' or enter a reference like '}
              {strongs.isReady && (
                <>
                  <span className="font-medium text-foreground">G25</span>, or a reference like{' '}
                </>
              )}
              <span className="font-medium text-foreground">John 3:16</span>.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_QUERIES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setQueryInput(example)
                    recordRecentSearch(example, 'keyword')
                  }}
                  className="cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {example}
                </button>
              ))}
              {strongs.isReady && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setQueryInput('G25')
                    recordRecentSearch('G25', 'keyword')
                  }}
                  className="cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  G25
                </button>
              )}
            </div>
            {renderRecentSearchesSection()}
          </CardContent>
        </Card>
      ) : needsStrongsAddon ? (
        <Card>
          <CardContent className="p-4 sm:p-5">
            <StrongsControls offlineBibleReady compact />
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
        <div className="space-y-3">
          {response && response.strongsEntries.length > 0 && (
            <Card>
              <CardContent className="divide-y divide-border/60 p-4 sm:p-5">
                {response.strongsEntries.map((entry) => (
                  <div
                    key={entry.code}
                    className="space-y-1 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="rounded bg-primary/12 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary">
                        {entry.code}
                      </span>
                      {entry.lemma && (
                        <span className="font-serif text-base font-semibold text-foreground">
                          {entry.lemma}
                        </span>
                      )}
                      {entry.transliteration && (
                        <span className="text-xs italic text-muted-foreground">
                          {entry.transliteration}
                        </span>
                      )}
                    </div>
                    {entry.definition && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {entry.definition}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent className="space-y-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No verses matched{' '}
                <span className="font-medium text-foreground">“{trimmedQuery}”</span>
                {scopeSuffix}.
              </p>
              {semantic.isSupported && trimmedQuery.length >= 3 && strongsQueryCodes.length === 0 && (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      updateFilters({
                        mode: 'semantic',
                        testament: search.testament,
                        book: search.book,
                      })
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Try Meaning search
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-3">
          {response && response.strongsEntries.length > 0 && (
            <Card>
              <CardContent className="divide-y divide-border/60 p-4 sm:p-5">
                {response.strongsEntries.map((entry) => (
                  <div
                    key={entry.code}
                    className="space-y-1 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="rounded bg-primary/12 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary">
                        {entry.code}
                      </span>
                      {entry.lemma && (
                        <span className="font-serif text-base font-semibold text-foreground">
                          {entry.lemma}
                        </span>
                      )}
                      {entry.transliteration && (
                        <span className="text-xs italic text-muted-foreground">
                          {entry.transliteration}
                        </span>
                      )}
                    </div>
                    {entry.definition && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {entry.definition}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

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
                  Word-form match
                </span>
              )}
              {searchQuery.isFetching && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-label="Updating results" />
              )}
            </div>
          </div>

          {!scopedBook && response && response.bookCounts.length >= 2 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {response.bookCounts.map((item) => (
                <button
                  key={item.bookId}
                  type="button"
                  onClick={() => {
                    hapticTap()
                    updateFilters({
                      testament: undefined,
                      book: item.bookId,
                    })
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-card/70 px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-primary/10 hover:text-primary"
                >
                  <span>{item.bookName}</span>
                  <span className="tabular-nums text-muted-foreground">{item.count}</span>
                </button>
              ))}
            </div>
          )}

          <Card>
            <div className="divide-y divide-border">
              {results.map((match) => {
                const combinedHighlights = match.strongsHighlightTerms
                  ? [...(response?.highlightTerms ?? []), ...match.strongsHighlightTerms]
                  : (response?.highlightTerms ?? [])
                const segments = splitHighlightSegments(
                  match.text,
                  combinedHighlights,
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
                    onClick={() => {
                      hapticTap()
                      recordRecentSearch(trimmedQuery, 'keyword')
                    }}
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

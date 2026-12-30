import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import {
  ArrowRight,
  Calendar,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Users,
} from 'lucide-react'
import { ListRowsSkeleton } from '@/components/shared/ContentSkeleton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { OfflineBibleControls } from '@/features/bible/components/OfflineBibleControls'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import { SemanticBibleControls } from '@/features/bible/components/SemanticBibleControls'
import {
  BIBLE_BOOKS,
  clampChapter,
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { useBibleSearchQuery } from '@/features/bible/hooks/useBibleSearch'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { useSemanticBibleSearchQuery } from '@/features/bible/hooks/useSemanticBibleSearch'
import { splitHighlightSegments } from '@/features/bible/lib/bibleSearchEngine'
import { searchBibleGraphDirectory } from '@/features/bible/lib/theographicApi'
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

const SEMANTIC_SKELETON_ROWS = [
  { refWidth: 'w-28', headingWidth: 'w-24', line2: 'w-[94%]', line3: 'w-[72%]' },
  { refWidth: 'w-24', headingWidth: 'w-32', line2: 'w-[88%]', line3: 'w-[60%]' },
  { refWidth: 'w-32', headingWidth: 'w-20', line2: 'w-[96%]', line3: 'w-[78%]' },
  { refWidth: 'w-24', headingWidth: 'w-28', line2: 'w-[90%]', line3: 'w-[64%]' },
  { refWidth: 'w-28', headingWidth: 'w-24', line2: 'w-[92%]', line3: 'w-[54%]' },
] as const

function SemanticResultsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          <span>{label}</span>
        </span>
      </div>

      <Card aria-hidden="true">
        <div className="divide-y divide-border">
          {SEMANTIC_SKELETON_ROWS.map((row, idx) => (
            <div key={idx} className="animate-pulse space-y-2.5 px-4 py-3.5 sm:px-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className={`h-4 rounded bg-muted ${row.refWidth}`} />
                  <div className={`h-3 rounded bg-muted/70 ${row.headingWidth}`} />
                </div>
                <div className="h-3 w-14 shrink-0 rounded bg-muted/70" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3.5 w-full rounded bg-muted/80" />
                <div className={`h-3.5 rounded bg-muted/80 ${row.line2}`} />
                <div className={`h-3.5 rounded bg-muted/70 ${row.line3}`} />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export function BibleSearchPage() {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const navigate = useNavigate()
  const search = useSearch({ from: '/bible/search' })
  const { isPublicMode } = useAuth()
  const { biblePosition } = usePreferences()
  const { isReady, isLoadingMeta } = useOfflineBible()
  const semantic = useSemanticBible()
  const bibleGraph = useBibleGraph()
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive

  const searchMode: SearchMode = search.mode === 'semantic' ? 'semantic' : 'keyword'
  const currentBook = getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const currentChapter = clampChapter(currentBook, biblePosition.chapter)

  const handleBack = () => {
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

  const parsedReference = useMemo(
    () => parseBibleReferenceQuery(queryInput, { allowBookOnly: true }),
    [queryInput],
  )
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
    isReady && searchMode === 'keyword',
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

  const graphMatches = useMemo(() => {
    if (!bibleGraphActive || trimmedQuery.length < 2) return []
    return searchBibleGraphDirectory(bibleGraph.directory, trimmedQuery, 6)
  }, [bibleGraphActive, bibleGraph.directory, trimmedQuery])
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
    ? 'Preparing Meaning Search…'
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
            className="cursor-pointer rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-background/60 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        backLabel={canGoBack ? 'Back' : 'Back to Bible'}
      />

      <div className="space-y-3">
        <SearchInput
          leadingIcon={
            searchMode === 'semantic' ? (
              <Sparkles
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary"
                aria-hidden="true"
              />
            ) : undefined
          }
          autoFocus={!urlQ}
          value={queryInput}
          onValueChange={setQueryInput}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (parsedReference) {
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
        />

        <div className="flex items-center justify-between gap-2">
          <SegmentedControl
            layout="inline"
            ariaLabel="Search mode"
            className="shrink-0"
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
            className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-primary/15 px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Jump to {referenceLabel}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        )}

        {graphMatches.length > 0 && (
          <Card>
            <CardContent className="space-y-2 p-3 sm:p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                People, Places &amp; Events
              </p>
              <div className="flex flex-wrap gap-1.5">
                {graphMatches.map((match) =>
                  match.type === 'events' ? (
                    <Link
                      key={`${match.type}:${match.id}`}
                      to="/bible/timeline"
                      search={{ event: match.id }}
                      onClick={() => hapticTap()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
                    >
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>{match.name}</span>
                      {match.subtitle && (
                        <span className="text-[11px] text-muted-foreground">· {match.subtitle}</span>
                      )}
                    </Link>
                  ) : (
                    <Link
                      key={`${match.type}:${match.id}`}
                      to="/bible/graph/$type/$id"
                      params={{ type: match.type, id: match.id }}
                      onClick={() => {
                        hapticTap()
                        window.scrollTo({ top: 0 })
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
                    >
                      {match.type === 'people' ? (
                        <User className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      ) : match.type === 'places' ? (
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      ) : (
                        <Users className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      )}
                      <span>{match.name}</span>
                      {match.subtitle && (
                        <span className="text-[11px] text-muted-foreground">· {match.subtitle}</span>
                      )}
                    </Link>
                  ),
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {isReady && searchMode === 'semantic' && isSemanticDownloaded && semantic.needsUpdate && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/8 px-3 py-2 text-xs">
            <span className="text-foreground">
              An update for Meaning Search is available for better results.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                hapticTap()
                void semantic.rebuildIndex()
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Update
            </Button>
          </div>
        )}
      </div>

      {isLoadingMeta ? (
        <Card>
          <CardContent className="py-10">
            <LoadingSpinner label="Checking Offline Bible…" />
          </CardContent>
        </Card>
      ) : !isReady ? (
        <Card>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <OfflineBibleControls
              compact
              contextNote={
                searchMode === 'semantic'
                  ? 'Meaning Search requires the Offline Bible add-on first. Enable Offline Bible below, then you can turn on Meaning Search (~25 MB download).'
                  : 'Bible Search requires the Offline Bible add-on. Enable it once to search the entire Berean Standard Bible and read any chapter offline (~25 MB download).'
              }
            />
            {!isPublicMode && (
              <p className="border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                You can enable or remove add-ons anytime in{' '}
                <Link to="/settings" className="font-medium text-primary underline underline-offset-4">
                  Settings
                </Link>
                .
              </p>
            )}
          </CardContent>
        </Card>
      ) : searchMode === 'semantic' ? (
        semantic.isLoadingSummary ? (
          <Card>
            <CardContent className="py-10">
              <LoadingSpinner label="Checking Meaning Search…" />
            </CardContent>
          </Card>
        ) : !isSemanticDownloaded ? (
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              <SemanticBibleControls offlineBibleReady compact />
              {!isPublicMode && (
                <p className="border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                  You can manage or remove add-ons anytime in{' '}
                  <Link
                    to="/settings"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    Settings
                  </Link>
                  .
                </p>
              )}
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
                    className="min-h-8 cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        ) : semanticSearchQuery.isError ? (
          <Card>
            <CardContent className="py-8 text-center">
              <p role="alert" className="text-sm text-destructive">
                {semanticSearchQuery.error instanceof Error
                  ? semanticSearchQuery.error.message
                  : 'Could not complete Meaning Search. Please try again.'}
              </p>
            </CardContent>
          </Card>
        ) : semanticSearchQuery.isPending || semanticResponse?.query !== trimmedQuery ? (
          <SemanticResultsSkeleton label={semanticPendingLabel} />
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
              </span>
              {semanticSearchQuery.isFetching && (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-primary"
                  aria-label="Updating semantic results"
                />
              )}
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
                    recordRecentSearch(example, 'keyword')
                  }}
                  className="cursor-pointer rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {example}
                </button>
              ))}
            </div>
            {renderRecentSearchesSection()}
          </CardContent>
        </Card>
      ) : searchQuery.isPending ? (
        <ListRowsSkeleton rows={5} label="Searching…" />
      ) : searchQuery.isError ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p role="alert" className="text-sm text-destructive">
              Could not search right now. Please try again.
            </p>
          </CardContent>
        </Card>
      ) : results.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No verses matched <span className="font-medium text-foreground">“{trimmedQuery}”</span>
              {scopeSuffix}.
            </p>
            {semantic.isSupported && trimmedQuery.length >= 3 && (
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
                  Word-form match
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

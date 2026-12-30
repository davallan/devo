import { useEffect, useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { Calendar, ChevronRight, Clock, GitBranch, List, Search, Sparkles } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import {
  BibleTimelineGraphic,
  EraConstellationRibbon,
  SemanticTimelineSkeleton,
  type TimelineEraGroup,
  type TimelineEventNode,
} from '@/features/bible/components/BibleTimelineGraphic'
import { SemanticBibleControls } from '@/features/bible/components/SemanticBibleControls'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { useOfflineBible } from '@/features/bible/hooks/useOfflineBible'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { useSemanticTimelineSearchQuery } from '@/features/bible/hooks/useSemanticTimelineSearch'
import {
  BIBLICAL_ERAS,
  type BiblicalEraId,
  formatEventStartDate,
  getBiblicalEraForDate,
  parseEventStartYear,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type TimelineViewMode = 'visual' | 'list'
type TimelineDensityMode = 'landmarks' | 'all'
type TimelineSearchMode = 'keyword' | 'semantic'

const VIEW_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<TimelineViewMode>> = [
  { value: 'visual', label: 'Visual', icon: Sparkles },
  { value: 'list', label: 'List', icon: List },
]

const SEARCH_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<TimelineSearchMode>> = [
  { value: 'semantic', label: 'Meaning', icon: Sparkles },
  { value: 'keyword', label: 'Keyword', icon: Search },
]

const SEMANTIC_STARTER_THEMES = [
  'Miracles of healing',
  'Covenant promises',
  'Faith under trial',
  'Prophets confronting kings',
  'Resurrection and hope',
] as const

const ERA_LABEL_BY_ID = new Map(BIBLICAL_ERAS.map((era) => [era.id, era.shortLabel]))

/**
 * Chronological Bible Timeline powered by the offline Theographic events directory (450 events),
 * offering an interactive time-scaled graphical meridian timeline, optional on-device Meaning Search
 * (thematic constellation heatmap + chronological or ranked matches), and a compact list view.
 */
export function BibleTimelinePage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const search = useSearch({ from: '/bible/timeline' })
  const bibleGraph = useBibleGraph()
  const offlineBible = useOfflineBible()
  const semantic = useSemanticBible()

  const selectedEra: BiblicalEraId = search.era ?? 'all'
  const urlQ = search.q ?? ''
  const [query, setQuery] = useState(urlQ)
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ)
  const [lastSyncedUrlQ, setLastSyncedUrlQ] = useState<string | null>(null)
  if (urlQ !== prevUrlQ) {
    setPrevUrlQ(urlQ)
    if (urlQ !== lastSyncedUrlQ) {
      setQuery(urlQ)
    }
  }

  const [viewMode, setViewMode] = useState<TimelineViewMode>('visual')
  const [density, setDensity] = useState<TimelineDensityMode>('landmarks')
  const [manualSearchMode, setManualSearchMode] = useState<TimelineSearchMode | null>(
    search.mode ?? null,
  )
  const searchMode: TimelineSearchMode =
    manualSearchMode ?? (semantic.isDownloaded ? 'semantic' : 'keyword')
  const isSemanticMode = searchMode === 'semantic'
  const canRunSemantic = isSemanticMode && semantic.isDownloaded

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible' })
    }
  }

  const updateSearchParams = (next: {
    era?: BiblicalEraId
    q?: string
    mode?: TimelineSearchMode
  }) => {
    const era = next.era ?? selectedEra
    const q = next.q !== undefined ? next.q : query
    const mode = next.mode ?? searchMode
    const trimmed = q.trim()
    void navigate({
      to: '/bible/timeline',
      search: {
        ...(era !== 'all' ? { era } : {}),
        ...(trimmed ? { q: trimmed } : {}),
        ...(mode !== (semantic.isDownloaded ? 'semantic' : 'keyword') ? { mode } : {}),
      },
      replace: true,
    })
  }

  const selectEra = (era: BiblicalEraId) => {
    hapticTap()
    updateSearchParams({ era })
  }

  const handleSearchModeChange = (nextMode: TimelineSearchMode) => {
    hapticTap()
    setManualSearchMode(nextMode)
    updateSearchParams({ mode: nextMode })
  }

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery)
    if (nextQuery.trim().length > 0 && selectedEra !== 'all') {
      const trimmed = nextQuery.trim()
      setLastSyncedUrlQ(trimmed)
      updateSearchParams({ era: 'all', q: nextQuery })
    }
  }

  // Warm the on-device embedding engine quietly when entering Meaning mode
  useEffect(() => {
    if (canRunSemantic && !semantic.engineReady && !semantic.isBusy) {
      semantic.warmEngine()
    }
  }, [canRunSemantic, semantic])

  // Keep URL query param synced gently so Back from an event page restores exact search state
  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed === (search.q ?? '')) return
    const timer = window.setTimeout(() => {
      setLastSyncedUrlQ(trimmed)
      void navigate({
        to: '/bible/timeline',
        search: {
          ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
          ...(trimmed ? { q: trimmed } : {}),
          ...(manualSearchMode ? { mode: manualSearchMode } : {}),
        },
        replace: true,
      })
    }, 320)
    return () => window.clearTimeout(timer)
  }, [query, search.q, selectedEra, manualSearchMode, navigate])

  const indexedEvents = useMemo<TimelineEventNode[]>(() => {
    const events = bibleGraph.directory?.events ?? []
    const preliminary = events
      .map((ev) => ({
        event: ev,
        eraId: getBiblicalEraForDate(ev.startDate),
        yearSort: parseEventStartYear(ev.startDate) ?? 99999,
        dateLabel: formatEventStartDate(ev.startDate),
      }))
      .sort((a, b) => a.yearSort - b.yearSort || a.event.name.localeCompare(b.event.name))

    // Mark the highest-reference events per era (plus overall notable events) as Landmarks
    const landmarkIds = new Set<string>()
    const byEra = new Map<Exclude<BiblicalEraId, 'all'>, typeof preliminary>()
    for (const item of preliminary) {
      const bucket = byEra.get(item.eraId)
      if (bucket) bucket.push(item)
      else byEra.set(item.eraId, [item])
    }
    for (const [, bucket] of byEra) {
      // Ensure every era contributes key anchor events so the bird's-eye graphic stays balanced
      const sortedByWeight = [...bucket].sort(
        (a, b) => b.event.numberOfReferences - a.event.numberOfReferences,
      )
      const targetCount = Math.min(bucket.length, Math.max(4, Math.ceil(bucket.length * 0.22)))
      for (let i = 0; i < targetCount; i++) {
        landmarkIds.add(sortedByWeight[i]!.event.id)
      }
      // Always include the opening anchor event of each era
      if (bucket[0]) landmarkIds.add(bucket[0].event.id)
    }

    return preliminary.map((item) => ({
      ...item,
      isLandmark: landmarkIds.has(item.event.id) || item.event.numberOfReferences >= 5,
    }))
  }, [bibleGraph.directory?.events])

  const densityOptions = useMemo<ReadonlyArray<SegmentedControlOption<TimelineDensityMode>>>(
    () => [
      { value: 'landmarks', label: 'Landmarks' },
      { value: 'all', label: `All (${indexedEvents.length})` },
    ],
    [indexedEvents.length],
  )

  const trimmedQuery = query.trim()
  const trimmedQueryLower = trimmedQuery.toLowerCase()
  const hasSemanticQuery = canRunSemantic && trimmedQuery.length >= 3

  // Query across all eras so the constellation ribbon shows the full cross-history theme heatmap
  // and clicking between eras filters instantaneously without re-running inference.
  const semanticSearch = useSemanticTimelineSearchQuery(
    query,
    { limit: 45 },
    canRunSemantic,
  )

  const isSemanticLoading =
    hasSemanticQuery &&
    (semanticSearch.isDebouncing || semanticSearch.isPending || semanticSearch.isFetching)

  const matchScores = useMemo<ReadonlyMap<string, number> | undefined>(() => {
    if (!hasSemanticQuery || isSemanticLoading || !semanticSearch.data) return undefined
    const map = new Map<string, number>()
    for (const hit of semanticSearch.data.hits) {
      map.set(hit.eventId, hit.score)
    }
    return map
  }, [hasSemanticQuery, isSemanticLoading, semanticSearch.data])

  const effectiveDensity: TimelineDensityMode = trimmedQueryLower ? 'all' : density

  const filteredEvents = useMemo(() => {
    if (hasSemanticQuery) {
      if (!matchScores) return []
      return indexedEvents.filter((item) => {
        if (!matchScores.has(item.event.id)) return false
        if (selectedEra !== 'all' && item.eraId !== selectedEra) return false
        return true
      })
    }

    return indexedEvents.filter((item) => {
      if (selectedEra !== 'all' && item.eraId !== selectedEra) return false
      if (effectiveDensity === 'landmarks' && !item.isLandmark) return false
      if (!trimmedQueryLower) return true
      return (
        item.event.name.toLowerCase().includes(trimmedQueryLower) ||
        (item.dateLabel?.toLowerCase().includes(trimmedQueryLower) ?? false)
      )
    })
  }, [
    indexedEvents,
    hasSemanticQuery,
    matchScores,
    selectedEra,
    effectiveDensity,
    trimmedQueryLower,
  ])

  const filteredIds = useMemo(
    () => new Set(filteredEvents.map((item) => item.event.id)),
    [filteredEvents],
  )

  const groupedByEra = useMemo<TimelineEraGroup[]>(() => {
    const map = new Map<Exclude<BiblicalEraId, 'all'>, TimelineEventNode[]>()
    for (const item of filteredEvents) {
      const bucket = map.get(item.eraId)
      if (bucket) bucket.push(item)
      else map.set(item.eraId, [item])
    }

    return BIBLICAL_ERAS.filter((era) => map.has(era.id)).map((era) => ({
      era,
      items: map.get(era.id)!,
    }))
  }, [filteredEvents])

  // In List view during Meaning Search, rank events by highest thematic relevance
  const rankedSemanticEvents = useMemo(() => {
    if (!matchScores) return []
    return [...filteredEvents].sort(
      (a, b) =>
        (matchScores.get(b.event.id) ?? 0) - (matchScores.get(a.event.id) ?? 0) ||
        a.yearSort - b.yearSort,
    )
  }, [filteredEvents, matchScores])

  const totalMatching = filteredEvents.length
  const totalSemanticAcrossAllEras = matchScores?.size ?? 0

  const subtitle = hasSemanticQuery
    ? isSemanticLoading
      ? 'Searching timeline by meaning…'
      : selectedEra === 'all'
        ? `${totalMatching.toLocaleString()} thematic ${totalMatching === 1 ? 'match' : 'matches'} across ${groupedByEra.length} ${groupedByEra.length === 1 ? 'era' : 'eras'}`
        : `${totalMatching.toLocaleString()} of ${totalSemanticAcrossAllEras.toLocaleString()} thematic matches in ${ERA_LABEL_BY_ID.get(selectedEra) ?? 'era'}`
    : `${totalMatching.toLocaleString()} of ${indexedEvents.length.toLocaleString()} events shown`

  if (bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Bible Timeline" onBack={handleBack} backLabel="Back" />
        <LoadingSpinner label="Loading timeline…" className="py-16" />
      </div>
    )
  }

  if (!bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Bible Timeline"
          subtitle="Chronological events across Scripture"
          onBack={handleBack}
          backLabel="Back"
        />
        <Card>
          <CardContent className="p-4 sm:p-5">
            <BibleGraphControls />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        title="Bible Timeline"
        subtitle={subtitle}
        onBack={handleBack}
        backLabel="Back"
        actions={
          <SegmentedControl
            layout="inline"
            size="sm"
            ariaLabel="Timeline display mode"
            options={VIEW_MODE_OPTIONS}
            value={viewMode}
            onChange={setViewMode}
          />
        }
      />

      {/* Self-contained Timeline Search Bar */}
      <Card className="bg-card/90">
        <CardContent className="space-y-2.5 p-3 sm:p-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <SearchInput
                value={query}
                onValueChange={handleQueryChange}
                placeholder={
                  isSemanticMode
                    ? 'Search by theme or story (e.g. miracles of healing, courage)…'
                    : 'Filter by event name or year (e.g. Exodus, Pentecost, 30)…'
                }
                aria-label={
                  isSemanticMode
                    ? 'Search Bible timeline by meaning'
                    : 'Filter Bible timeline events by keyword'
                }
              />
            </div>
            {semantic.isSupported && (
              <div className="shrink-0">
                <SegmentedControl
                  layout="inline"
                  size="sm"
                  ariaLabel="Timeline search mode"
                  options={SEARCH_MODE_OPTIONS}
                  value={searchMode}
                  onChange={handleSearchModeChange}
                />
              </div>
            )}
          </div>

          {/* Meaning Search setup prompt when user switches to Meaning before downloading */}
          {isSemanticMode && !semantic.isDownloaded && (
            <div className="border-t border-border/60 pt-3">
              <SemanticBibleControls offlineBibleReady={offlineBible.isReady} />
            </div>
          )}

          {/* Subtle square-cornered prompt suggestions inside the search box (distinct from era filters) */}
          {canRunSemantic && !trimmedQuery && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="mr-0.5 text-[11px] font-medium text-muted-foreground">
                Try a theme:
              </span>
              {SEMANTIC_STARTER_THEMES.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  onClick={() => {
                    hapticTap()
                    handleQueryChange(theme)
                  }}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md bg-secondary/75 px-2 py-0.5 text-xs text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-primary/80" aria-hidden="true" />
                  <span>{theme}</span>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Visual mode: Story of Scripture horizontal bar handles Era selection + Landmarks/All density */}
      {viewMode === 'visual' ? (
        <EraConstellationRibbon
          allEvents={indexedEvents}
          filteredIds={filteredIds}
          selectedEra={selectedEra}
          onSelectEra={selectEra}
          matchScores={matchScores}
          footerAction={
            !trimmedQuery ? (
              <SegmentedControl
                layout="inline"
                size="sm"
                ariaLabel="Event detail level"
                options={densityOptions}
                value={density}
                onChange={setDensity}
              />
            ) : undefined
          }
        />
      ) : (
        /* List mode: dedicated Era filter strip + Landmarks/All density */
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Filter by era
            </span>
            {!trimmedQuery && (
              <SegmentedControl
                layout="inline"
                size="sm"
                ariaLabel="Event detail level"
                options={densityOptions}
                value={density}
                onChange={setDensity}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={selectedEra === 'all'}
              onClick={() => selectEra('all')}
              className={cn(
                'inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selectedEra === 'all'
                  ? 'border-primary bg-primary/12 text-foreground'
                  : 'border-border/80 bg-card/70 text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              All Eras
            </button>
            {BIBLICAL_ERAS.map((era) => (
              <button
                key={era.id}
                type="button"
                aria-pressed={selectedEra === era.id}
                onClick={() => selectEra(era.id)}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selectedEra === era.id
                    ? 'border-primary bg-primary/12 text-foreground'
                    : 'border-border/80 bg-card/70 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {era.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Subtle status row for completed Meaning Search */}
      {hasSemanticQuery && !isSemanticLoading && semanticSearch.data && totalMatching > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {viewMode === 'visual'
                ? 'Shown chronologically across history'
                : 'Ranked by best thematic match'}
            </span>
          </span>
          <span className="tabular-nums text-[11px]">
            {semanticSearch.data.elapsedMs}ms
            {semanticSearch.data.reranked ? ' · Enhanced' : ''}
          </span>
        </div>
      )}

      {/* Main Timeline Body */}
      {isSemanticMode && !semantic.isDownloaded ? null : hasSemanticQuery && isSemanticLoading ? (
        <SemanticTimelineSkeleton
          label={
            semantic.sync.phase === 'loading-model'
              ? 'Warming Meaning Search model…'
              : semantic.rerankerEnabled
                ? 'Finding & ranking matching moments…'
                : 'Searching biblical history by meaning…'
          }
        />
      ) : hasSemanticQuery && semanticSearch.isError ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {semanticSearch.error instanceof Error
                ? semanticSearch.error.message
                : 'Could not complete timeline Meaning Search.'}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                void semanticSearch.refetch()
              }}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : canRunSemantic && trimmedQuery.length > 0 && trimmedQuery.length < 3 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Type at least 3 characters to search the timeline by meaning.
          </CardContent>
        </Card>
      ) : totalMatching === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <Clock className="mx-auto h-7 w-7 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {hasSemanticQuery && selectedEra !== 'all' && totalSemanticAcrossAllEras > 0
                ? `No thematic matches in ${ERA_LABEL_BY_ID.get(selectedEra) ?? 'this era'}, but ${totalSemanticAcrossAllEras} found across other eras.`
                : 'No timeline events match your current filter.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {hasSemanticQuery && selectedEra !== 'all' && totalSemanticAcrossAllEras > 0 && (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => selectEra('all')}
                >
                  Show all eras ({totalSemanticAcrossAllEras})
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  hapticTap()
                  setQuery('')
                  setDensity('all')
                  if (selectedEra !== 'all') selectEra('all')
                }}
              >
                Clear filters
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : viewMode === 'visual' ? (
        <BibleTimelineGraphic groups={groupedByEra} matchScores={matchScores} />
      ) : hasSemanticQuery && matchScores ? (
        <Card>
          <div className="divide-y divide-border/75">
            {rankedSemanticEvents.map(({ event, eraId, dateLabel }) => {
              const score = matchScores.get(event.id)
              return (
                <Link
                  key={event.id}
                  to="/bible/graph/$type/$id"
                  params={{ type: 'events', id: event.id }}
                  onClick={() => {
                    hapticTap()
                    window.scrollTo({ top: 0 })
                  }}
                  className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{event.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {ERA_LABEL_BY_ID.get(eraId)}
                        {dateLabel ? ` · ${dateLabel}` : ''} · {event.numberOfReferences}{' '}
                        {event.numberOfReferences === 1 ? 'ref' : 'refs'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {score !== undefined && (
                      <Badge
                        variant="outline"
                        className="border-primary/35 bg-primary/8 px-1.5 py-0 text-[10px] font-medium tabular-nums text-primary"
                      >
                        {Math.round(score * 100)}%
                      </Badge>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </div>
                </Link>
              )
            })}
          </div>
        </Card>
      ) : (
        <div className="space-y-5">
          {groupedByEra.map(({ era, items }) => (
            <section key={era.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="font-serif text-base font-semibold text-foreground">{era.label}</h2>
                <span className="text-xs text-muted-foreground">
                  {era.rangeLabel} · {items.length}
                </span>
              </div>

              <Card>
                <div className="divide-y divide-border/75">
                  {items.map(({ event, dateLabel }) => (
                    <Link
                      key={event.id}
                      to="/bible/graph/$type/$id"
                      params={{ type: 'events', id: event.id }}
                      onClick={() => {
                        hapticTap()
                        window.scrollTo({ top: 0 })
                      }}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {event.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {dateLabel ? `${dateLabel} · ` : ''}
                            {event.numberOfReferences}{' '}
                            {event.numberOfReferences === 1 ? 'reference' : 'references'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </Card>
            </section>
          ))}
        </div>
      )}

      <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-[11px] text-muted-foreground">
        <GitBranch className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Dates follow Dr. Floyd Nolen Jones / Ussher chronology via Theographic.</span>
      </p>
    </div>
  )
}

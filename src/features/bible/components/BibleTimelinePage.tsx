import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useCanGoBack,
  useLocation,
  useNavigate,
  useRouter,
  useSearch,
} from '@tanstack/react-router'
import {
  Calendar,
  ChevronRight,
  Clock,
  GitBranch,
  List,
  Loader2,
  Mountain,
  Sparkles,
} from 'lucide-react'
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
  SemanticTimelineSkeleton,
  type TimelineEraGroup,
  type TimelineEventNode,
} from '@/features/bible/components/BibleTimelineGraphic'
import { TimelineEraPicker } from '@/features/bible/components/TimelineEraPicker'
import { TimelineEventDetailsModal } from '@/features/bible/components/TimelineEventDetailsModal'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { useSemanticBible } from '@/features/bible/hooks/useSemanticBible'
import { useSemanticTimelineSearchQuery } from '@/features/bible/hooks/useSemanticTimelineSearch'
import {
  BIBLICAL_ERAS,
  type BiblicalEraId,
  formatEventStartDate,
  getBiblicalEraForDate,
  parseEventStartYear,
} from '@/features/bible/lib/theographicApi'
import {
  readTimelineSnapshot,
  writeTimelineSnapshot,
} from '@/features/bible/lib/timelineScrollMemory'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type TimelineViewMode = 'visual' | 'list'
type TimelineDensityMode = 'landmarks' | 'all'

const VIEW_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<TimelineViewMode>> = [
  { value: 'visual', label: 'Visual', icon: Sparkles },
  { value: 'list', label: 'List', icon: List },
]

const DENSITY_OPTIONS: ReadonlyArray<SegmentedControlOption<TimelineDensityMode>> = [
  { value: 'landmarks', label: 'Landmarks', icon: Mountain },
  { value: 'all', label: 'All' },
]

const ERA_LABEL_BY_ID = new Map(BIBLICAL_ERAS.map((era) => [era.id, era.shortLabel]))

const LIST_SKELETON_WIDTHS = [
  { title: 'w-48', meta: 'w-28' },
  { title: 'w-56', meta: 'w-24' },
  { title: 'w-40', meta: 'w-32' },
  { title: 'w-52', meta: 'w-28' },
  { title: 'w-44', meta: 'w-24' },
] as const

function SemanticListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      <div className="flex items-center gap-2 px-0.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
        <span>{label}</span>
      </div>

      <Card aria-hidden="true">
        <div className="divide-y divide-border/75">
          {LIST_SKELETON_WIDTHS.map((row, idx) => (
            <div
              key={idx}
              className="flex min-h-12 animate-pulse items-center justify-between gap-3 px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-7 w-7 shrink-0 rounded-lg bg-muted" />
                <div className="min-w-0 space-y-1.5">
                  <div className={`h-3.5 max-w-full rounded bg-muted ${row.title}`} />
                  <div className={`h-3 max-w-full rounded bg-muted/70 ${row.meta}`} />
                </div>
              </div>
              <div className="h-4 w-9 shrink-0 rounded-full bg-muted/70" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

/**
 * Chronological Bible Timeline powered by the offline Theographic events directory,
 * with automatic on-device Meaning Search (falling back to keyword filtering when unavailable),
 * era filter pills, a time-scaled vertical meridian timeline, and modal/drawer event details.
 */
export function BibleTimelinePage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const search = useSearch({ from: '/bible/timeline' })
  const historyKey = useLocation({
    select: (loc) => {
      const state = loc.state as { __TSR_key?: string; key?: string } | undefined
      return state?.__TSR_key ?? state?.key ?? loc.href
    },
  })
  const bibleGraph = useBibleGraph()
  const semantic = useSemanticBible()

  // Snapshot stored for this exact router history entry (present when returning via Back)
  const [restoredSnapshot] = useState(() => readTimelineSnapshot(historyKey))

  const selectedEra: BiblicalEraId = search.era ?? 'all'
  const targetEventId = search.event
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

  const [viewMode, setViewMode] = useState<TimelineViewMode>(
    () => restoredSnapshot?.viewMode ?? 'visual',
  )
  const [density, setDensity] = useState<TimelineDensityMode>(
    () => restoredSnapshot?.density ?? 'landmarks',
  )
  const [selectedEvent, setSelectedEvent] = useState<{ id: string; name: string } | null>(null)

  const expandedIdsRef = useRef<string[]>(
    restoredSnapshot?.expandedEventIds ?? (targetEventId ? [targetEventId] : []),
  )
  const latestScrollYRef = useRef<number>(restoredSnapshot?.scrollY ?? 0)
  const hasRestoredScrollRef = useRef<boolean>(false)
  const stateRef = useRef({ viewMode, density, historyKey })
  useEffect(() => {
    stateRef.current = { viewMode, density, historyKey }
  }, [viewMode, density, historyKey])

  const persistCurrentPosition = useCallback((scrollY?: number) => {
    const current = stateRef.current
    const y = typeof scrollY === 'number' ? scrollY : latestScrollYRef.current
    writeTimelineSnapshot(current.historyKey, {
      viewMode: current.viewMode,
      density: current.density,
      expandedEventIds: expandedIdsRef.current,
      scrollY: y,
    })
  }, [])

  const handleExpandedIdsChange = useCallback(
    (ids: string[]) => {
      expandedIdsRef.current = ids
      persistCurrentPosition()
    },
    [persistCurrentPosition],
  )

  const canRunSemantic = semantic.isDownloaded

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible' })
    }
  }

  const updateSearchParams = (next: { era?: BiblicalEraId; q?: string }) => {
    const era = next.era ?? selectedEra
    const q = next.q !== undefined ? next.q : query
    const trimmed = q.trim()
    void navigate({
      to: '/bible/timeline',
      search: {
        ...(era !== 'all' ? { era } : {}),
        ...(trimmed ? { q: trimmed } : {}),
      },
      replace: true,
    })
  }

  const selectEra = (era: BiblicalEraId) => {
    hapticTap()
    updateSearchParams({ era })
  }

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery)
    if (nextQuery.trim().length > 0 && selectedEra !== 'all') {
      const trimmed = nextQuery.trim()
      setLastSyncedUrlQ(trimmed)
      updateSearchParams({ era: 'all', q: nextQuery })
    }
  }

  // Warm the on-device embedding engine quietly when Meaning Search is available
  useEffect(() => {
    if (canRunSemantic && !semantic.engineReady && !semantic.isBusy) {
      semantic.warmEngine()
    }
  }, [canRunSemantic, semantic])

  // Keep URL query param synced gently so Back restores search state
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
        },
        replace: true,
      })
    }, 320)
    return () => window.clearTimeout(timer)
  }, [query, search.q, selectedEra, navigate])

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

    // Mark the highest-reference events per era (plus opening anchor) as Landmarks
    const landmarkIds = new Set<string>()
    const byEra = new Map<Exclude<BiblicalEraId, 'all'>, typeof preliminary>()
    for (const item of preliminary) {
      const bucket = byEra.get(item.eraId)
      if (bucket) bucket.push(item)
      else byEra.set(item.eraId, [item])
    }
    for (const [, bucket] of byEra) {
      const sortedByWeight = [...bucket].sort(
        (a, b) => b.event.numberOfReferences - a.event.numberOfReferences,
      )
      const targetCount = Math.min(bucket.length, Math.max(4, Math.ceil(bucket.length * 0.22)))
      for (let i = 0; i < targetCount; i++) {
        landmarkIds.add(sortedByWeight[i]!.event.id)
      }
      if (bucket[0]) landmarkIds.add(bucket[0].event.id)
    }

    return preliminary.map((item) => ({
      ...item,
      isLandmark: landmarkIds.has(item.event.id) || item.event.numberOfReferences >= 5,
    }))
  }, [bibleGraph.directory?.events])

  const eventNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const node of indexedEvents) {
      map.set(node.event.id, node.event.name)
    }
    return map
  }, [indexedEvents])

  const trimmedQuery = query.trim()
  const trimmedQueryLower = trimmedQuery.toLowerCase()
  const hasSemanticQuery = canRunSemantic && trimmedQuery.length >= 3

  // Query across all eras so switching era pills after a search filters instantaneously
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
      if (
        effectiveDensity === 'landmarks' &&
        !item.isLandmark &&
        item.event.id !== targetEventId
      ) {
        return false
      }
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
    targetEventId,
    trimmedQueryLower,
  ])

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

  const hasMatches = filteredEvents.length > 0
  const hasOtherEraSemanticMatches =
    hasSemanticQuery && selectedEra !== 'all' && (matchScores?.size ?? 0) > 0

  const shouldRestoreSavedScroll = Boolean(restoredSnapshot && restoredSnapshot.scrollY > 0)

  // Restore saved scroll position once directory & search results have rendered on back navigation
  useEffect(() => {
    if (!shouldRestoreSavedScroll || !restoredSnapshot || hasRestoredScrollRef.current) return
    if (bibleGraph.isLoadingDirectory || isSemanticLoading) return
    if (!hasMatches) return

    hasRestoredScrollRef.current = true
    const targetY = restoredSnapshot.scrollY

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' })
      // Second frame corrects for any initial layout / router restoration settling
      raf2 = window.requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - targetY) > 2) {
          window.scrollTo({ top: targetY, behavior: 'instant' })
        }
        latestScrollYRef.current = window.scrollY
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      if (raf2) window.cancelAnimationFrame(raf2)
    }
  }, [shouldRestoreSavedScroll, restoredSnapshot, bibleGraph.isLoadingDirectory, isSemanticLoading, hasMatches])

  // Auto-scroll to focused event when in List view (TimelineGraphic handles Visual view)
  const listContainerRef = useRef<HTMLDivElement | null>(null)
  const lastScrolledListFocusRef = useRef<string | null>(
    shouldRestoreSavedScroll ? (targetEventId ?? null) : null,
  )
  useEffect(() => {
    if (viewMode !== 'list' || !targetEventId || shouldRestoreSavedScroll) {
      if (!targetEventId) lastScrolledListFocusRef.current = null
      return
    }
    if (lastScrolledListFocusRef.current === targetEventId) return
    if (bibleGraph.isLoadingDirectory || isSemanticLoading || !hasMatches) return

    let raf1 = 0
    const timer = window.setTimeout(() => {
      raf1 = window.requestAnimationFrame(() => {
        const target = listContainerRef.current?.querySelector<HTMLElement>(
          `[data-timeline-event-id="${CSS.escape(targetEventId)}"]`,
        )
        if (!target) return
        lastScrolledListFocusRef.current = targetEventId
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'center',
        })
      })
    }, 60)

    return () => {
      window.clearTimeout(timer)
      window.cancelAnimationFrame(raf1)
    }
  }, [viewMode, targetEventId, shouldRestoreSavedScroll, bibleGraph.isLoadingDirectory, isSemanticLoading, hasMatches])

  // Continuously save scroll offset (rAF-throttled) and UI state under the current history key
  useEffect(() => {
    let rafId: number | null = null
    const handleScroll = () => {
      // Wait until initial back-navigation scroll restoration finishes before recording new offsets
      if (restoredSnapshot && !hasRestoredScrollRef.current) return
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        latestScrollYRef.current = window.scrollY
        persistCurrentPosition(window.scrollY)
      })
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      persistCurrentPosition()
    }
  }, [restoredSnapshot, persistCurrentPosition])

  // Also persist immediately when viewMode, density, or historyKey updates
  useEffect(() => {
    persistCurrentPosition()
  }, [viewMode, density, historyKey, persistCurrentPosition])

  const subtitle = hasSemanticQuery
    ? isSemanticLoading
      ? 'Searching Scripture by meaning…'
      : 'Matching moments across Scripture'
    : 'Biblical Events'

  const openEventDetails = (id: string, name: string) => {
    setSelectedEvent({ id, name })
  }

  if (bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Timeline" onBack={handleBack} backLabel="Back" />
        <LoadingSpinner label="Loading timeline…" className="py-16" />
      </div>
    )
  }

  if (!bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Timeline"
          subtitle="Biblical Events"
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
        title="Timeline"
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

      {/* Consolidated Search Bar */}
      <SearchInput
        value={query}
        onValueChange={handleQueryChange}
        placeholder={
          canRunSemantic
            ? 'Search themes, stories, or events…'
            : 'Filter events or dates (e.g. Exodus, Pentecost, 30)…'
        }
        aria-label={canRunSemantic ? 'Search timeline by meaning' : 'Filter timeline events'}
      />

      {/* Single-line Filter Bar: Era Picker + Landmarks / All toggle */}
      <div className="flex items-center justify-between gap-2">
        <TimelineEraPicker selectedEra={selectedEra} onSelectEra={selectEra} />
        {!trimmedQuery && (
          <div className="shrink-0">
            <SegmentedControl
              layout="inline"
              size="sm"
              ariaLabel="Event detail level"
              options={DENSITY_OPTIONS}
              value={density}
              onChange={setDensity}
            />
          </div>
        )}
      </div>

      {/* Subtle status row for completed Meaning Search */}
      {hasSemanticQuery && !isSemanticLoading && semanticSearch.data && hasMatches && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {viewMode === 'visual'
                ? 'Shown chronologically across history'
                : 'Ranked by best match'}
            </span>
          </span>
          <span className="tabular-nums text-[11px]">
            {semanticSearch.data.elapsedMs}ms
            {semanticSearch.data.reranked ? ' · Enhanced' : ''}
          </span>
        </div>
      )}

      {/* Main Timeline Body */}
      {hasSemanticQuery && isSemanticLoading ? (
        viewMode === 'list' ? (
          <SemanticListSkeleton
            label={
              semantic.sync.phase === 'loading-model'
                ? 'Warming Meaning Search model…'
                : semantic.rerankerEnabled
                  ? 'Finding & ranking matching moments…'
                  : 'Searching biblical history by meaning…'
            }
          />
        ) : (
          <SemanticTimelineSkeleton
            label={
              semantic.sync.phase === 'loading-model'
                ? 'Warming Meaning Search model…'
                : semantic.rerankerEnabled
                  ? 'Finding & ranking matching moments…'
                  : 'Searching biblical history by meaning…'
            }
          />
        )
      ) : hasSemanticQuery && semanticSearch.isError ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {semanticSearch.error instanceof Error
                ? semanticSearch.error.message
                : 'Could not complete timeline search.'}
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
      ) : !hasMatches ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <Clock className="mx-auto h-7 w-7 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {hasOtherEraSemanticMatches
                ? `No matching moments in ${ERA_LABEL_BY_ID.get(selectedEra) ?? 'this era'}, but matches were found in other eras.`
                : 'No timeline events match your current filter.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {hasOtherEraSemanticMatches && (
                <Button type="button" variant="default" size="sm" onClick={() => selectEra('all')}>
                  Show all eras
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
        <BibleTimelineGraphic
          groups={groupedByEra}
          matchScores={matchScores}
          focusEventId={targetEventId}
          skipFocusAutoScroll={shouldRestoreSavedScroll}
          initialExpandedIds={restoredSnapshot?.expandedEventIds}
          onExpandedIdsChange={handleExpandedIdsChange}
          onOpenEventDetails={openEventDetails}
        />
      ) : hasSemanticQuery && matchScores ? (
        <div ref={listContainerRef}>
          <Card>
            <div className="divide-y divide-border/75">
              {rankedSemanticEvents.map(({ event, eraId, dateLabel, isLandmark }) => {
                const score = matchScores.get(event.id)
                const isTarget = event.id === targetEventId
                return (
                  <button
                    key={event.id}
                    data-timeline-event-id={event.id}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      openEventDetails(event.id, event.name)
                    }}
                    className={cn(
                      'flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
                      isTarget && 'bg-primary/8',
                    )}
                  >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{event.name}</p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>
                          {ERA_LABEL_BY_ID.get(eraId)}
                          {dateLabel ? ` · ${dateLabel}` : ''}
                        </span>
                        {isLandmark && (
                          <Mountain
                            className="h-3 w-3 shrink-0 text-primary/80"
                            aria-label="Landmark"
                          />
                        )}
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
                </button>
              )
            })}
            </div>
          </Card>
        </div>
      ) : (
        <div ref={listContainerRef} className="space-y-5">
          {groupedByEra.map(({ era, items }) => (
            <section key={era.id} className="space-y-2">
              <div className="space-y-0.5 px-0.5">
                <h2 className="font-serif text-base font-semibold text-foreground">{era.label}</h2>
                <p className="text-xs text-muted-foreground">{era.rangeLabel}</p>
              </div>

              <Card>
                <div className="divide-y divide-border/75">
                  {items.map(({ event, dateLabel, isLandmark }) => {
                    const isTarget = event.id === targetEventId
                    return (
                      <button
                        key={event.id}
                        data-timeline-event-id={event.id}
                        type="button"
                        onClick={() => {
                          hapticTap()
                          openEventDetails(event.id, event.name)
                        }}
                        className={cn(
                          'flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5',
                          isTarget && 'bg-primary/8',
                        )}
                      >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {event.name}
                          </p>
                          {(dateLabel || isLandmark) && (
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              {dateLabel && <span className="tabular-nums">{dateLabel}</span>}
                              {isLandmark && (
                                <Mountain
                                  className="h-3 w-3 shrink-0 text-primary/80"
                                  aria-label="Landmark"
                                />
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                    )
                  })}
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

      <TimelineEventDetailsModal
        eventId={selectedEvent?.id ?? null}
        fallbackName={selectedEvent?.name ?? null}
        onSelectEvent={(nextId) =>
          setSelectedEvent({
            id: nextId,
            name: eventNameById.get(nextId) ?? 'Event Details',
          })
        }
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  )
}

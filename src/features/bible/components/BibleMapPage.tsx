import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Compass,
  GitBranch,
  Globe,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  Scan,
  User,
  Users,
  X,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  BibleAtlasCanvas,
  type BibleAtlasCanvasHandle,
} from '@/features/bible/components/BibleAtlasCanvas'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import { TimelineEraPicker } from '@/features/bible/components/TimelineEraPicker'
import { getBibleBook, type Testament } from '@/features/bible/data/bibleBooks'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import {
  type AtlasCameraState,
  clearLatestAtlasSnapshot,
  readAtlasSnapshot,
  readLatestAtlasSnapshot,
  writeAtlasSnapshot,
} from '@/features/bible/lib/atlasMapMemory'
import {
  ATLAS_FEATURE_CATEGORIES,
  type AtlasEntityFocus,
  type AtlasFeatureCategory,
  type AtlasPlace,
  buildAtlasEntityFocus,
  buildBibleAtlasIndex,
  filterAtlasPlaces,
  formatAtlasCoords,
  QUICK_MAP_PEOPLE,
} from '@/features/bible/lib/bibleAtlas'
import {
  BIBLE_GRAPH_MAP_QUERY_KEY,
  fetchBibleGraphMapDataset,
} from '@/features/bible/lib/bibleGraphMap'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

const ERA_LABEL_BY_ID = new Map(BIBLICAL_ERAS.map((era) => [era.id, era.label]))

const CATEGORY_DOT_CLASS: Record<AtlasFeatureCategory, string> = {
  city: 'bg-orange-700 dark:bg-orange-400',
  region: 'bg-indigo-700 dark:bg-indigo-300',
  mountain: 'bg-lime-800 dark:bg-lime-400',
  water: 'bg-sky-700 dark:bg-sky-400',
  landmark: 'bg-pink-700 dark:bg-pink-400',
  island: 'bg-teal-700 dark:bg-teal-400',
  other: 'bg-primary',
}

type MapSearchMatch =
  | { kind: 'place'; id: string; name: string; sub: string; place: AtlasPlace }
  | { kind: 'person'; id: string; name: string; sub: string }
  | { kind: 'event'; id: string; name: string; sub: string }

export function BibleMapPage() {
  const router = useRouter()
  const location = useLocation()
  const navigate = useNavigate()
  const search = useSearch({ from: '/bible/map' })
  const bibleGraph = useBibleGraph()
  const mapRef = useRef<BibleAtlasCanvasHandle | null>(null)

  const historyKey =
    (location.state as { __TSR_key?: string } | undefined)?.__TSR_key ?? location.href

  // Resolve initial state once from URL search params + history/session snapshot
  const [initialContext] = useState(() => {
    const hasUrlParams = Boolean(
      search.place ||
        search.person ||
        search.event ||
        search.era ||
        search.testament ||
        search.book ||
        search.category ||
        search.modern ||
        search.terrain,
    )
    const historySnapshot = readAtlasSnapshot(historyKey)
    const fallbackSnapshot = !hasUrlParams ? readLatestAtlasSnapshot() : null
    const snapshot = historySnapshot ?? fallbackSnapshot

    const selectedEra: BiblicalEraId = search.era ?? snapshot?.selectedEra ?? 'all'
    const book = search.book ?? (hasUrlParams ? undefined : snapshot?.book)
    const testament = book
      ? undefined
      : (search.testament ?? (hasUrlParams ? undefined : snapshot?.testament))
    const category: AtlasFeatureCategory | 'all' =
      search.category ?? (hasUrlParams ? 'all' : (snapshot?.category ?? 'all'))
    const selectedPlaceId = search.place ?? snapshot?.selectedPlaceId ?? null
    const focusedPersonId =
      search.person ?? (hasUrlParams ? null : (snapshot?.focusedPersonId ?? null))
    const focusedEventId = focusedPersonId
      ? null
      : (search.event ?? (hasUrlParams ? null : (snapshot?.focusedEventId ?? null)))
    const showModernOverlay =
      search.modern ?? (hasUrlParams ? false : (snapshot?.showModernOverlay ?? false))
    const terrain3d = search.terrain ?? (hasUrlParams ? false : (snapshot?.terrain3d ?? false))
    const camera = snapshot?.camera ?? null

    return {
      selectedEra,
      testament,
      book,
      category,
      selectedPlaceId,
      focusedPersonId,
      focusedEventId,
      showModernOverlay,
      terrain3d,
      camera,
      shouldFlyInitialPlace: Boolean(selectedPlaceId && !camera),
      shouldFitInitialEntity: Boolean((focusedPersonId || focusedEventId) && !selectedPlaceId && !camera),
    }
  })

  const [selectedEra, setSelectedEra] = useState<BiblicalEraId>(initialContext.selectedEra)
  const [scopeTestament, setScopeTestament] = useState<Testament | undefined>(
    initialContext.testament,
  )
  const [scopeBook, setScopeBook] = useState<string | undefined>(initialContext.book)
  const [category, setCategory] = useState<AtlasFeatureCategory | 'all'>(initialContext.category)
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(
    initialContext.selectedPlaceId,
  )
  const [focusedPersonId, setFocusedPersonId] = useState<string | null>(
    initialContext.focusedPersonId,
  )
  const [focusedEventId, setFocusedEventId] = useState<string | null>(initialContext.focusedEventId)
  const [showModernOverlay, setShowModernOverlay] = useState(initialContext.showModernOverlay)
  const [terrain3d, setTerrain3d] = useState(initialContext.terrain3d)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)

  const latestCameraRef = useRef<AtlasCameraState | null>(initialContext.camera)
  const pendingPlaceFlyRef = useRef<string | null>(
    initialContext.shouldFlyInitialPlace ? initialContext.selectedPlaceId : null,
  )
  const pendingEntityFitRef = useRef<boolean>(initialContext.shouldFitInitialEntity)
  const latestStateRef = useRef({
    historyKey,
    selectedEra,
    testament: scopeTestament,
    book: scopeBook,
    category,
    selectedPlaceId,
    focusedPersonId,
    focusedEventId,
    showModernOverlay,
    terrain3d,
  })

  const scopedBookObj = useMemo(() => (scopeBook ? getBibleBook(scopeBook) : undefined), [scopeBook])

  const persistSnapshot = useCallback(
    (cameraOverride?: AtlasCameraState | null) => {
      const cam =
        cameraOverride !== undefined
          ? cameraOverride
          : (mapRef.current?.getCamera() ?? latestCameraRef.current)
      if (cam) latestCameraRef.current = cam
      writeAtlasSnapshot(historyKey, {
        selectedEra,
        testament: scopeTestament,
        book: scopeBook,
        category,
        selectedPlaceId,
        focusedPersonId,
        focusedEventId,
        showModernOverlay,
        terrain3d,
        camera: cam ?? null,
      })
    },
    [
      historyKey,
      selectedEra,
      scopeTestament,
      scopeBook,
      category,
      selectedPlaceId,
      focusedPersonId,
      focusedEventId,
      showModernOverlay,
      terrain3d,
    ],
  )

  // Sync contextual state to URL search params & session memory
  useEffect(() => {
    latestStateRef.current = {
      historyKey,
      selectedEra,
      testament: scopeTestament,
      book: scopeBook,
      category,
      selectedPlaceId,
      focusedPersonId,
      focusedEventId,
      showModernOverlay,
      terrain3d,
    }
    persistSnapshot()

    const nextEra = selectedEra === 'all' ? undefined : selectedEra
    const nextBook = scopeBook
    const nextTestament = scopeBook ? undefined : scopeTestament
    const nextCategory = category === 'all' ? undefined : category
    const nextPlace = selectedPlaceId ?? undefined
    const nextPerson = focusedPersonId ?? undefined
    const nextEvent = nextPerson ? undefined : (focusedEventId ?? undefined)
    const nextModern = showModernOverlay ? true : undefined
    const nextTerrain = terrain3d ? true : undefined

    if (
      search.era !== nextEra ||
      search.testament !== nextTestament ||
      search.book !== nextBook ||
      search.category !== nextCategory ||
      search.place !== nextPlace ||
      search.person !== nextPerson ||
      search.event !== nextEvent ||
      search.modern !== nextModern ||
      search.terrain !== nextTerrain
    ) {
      void navigate({
        to: '/bible/map',
        search: {
          era: nextEra,
          testament: nextTestament,
          book: nextBook,
          category: nextCategory,
          place: nextPlace,
          person: nextPerson,
          event: nextEvent,
          modern: nextModern,
          terrain: nextTerrain,
        },
        replace: true,
      })
    }
  }, [
    historyKey,
    selectedEra,
    scopeTestament,
    scopeBook,
    category,
    selectedPlaceId,
    focusedPersonId,
    focusedEventId,
    showModernOverlay,
    terrain3d,
    search.era,
    search.testament,
    search.book,
    search.category,
    search.place,
    search.person,
    search.event,
    search.modern,
    search.terrain,
    navigate,
    persistSnapshot,
  ])

  // Lock background scroll & support Escape to exit fullscreen
  useEffect(() => {
    if (!isFullscreen) return
    const unlock = lockBodyScroll()
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      setIsFullscreen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      unlock()
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isFullscreen])

  // Flush final camera state on unmount
  useEffect(() => {
    return () => {
      const snap = latestStateRef.current
      writeAtlasSnapshot(snap.historyKey, {
        selectedEra: snap.selectedEra,
        testament: snap.testament,
        book: snap.book,
        category: snap.category,
        selectedPlaceId: snap.selectedPlaceId,
        focusedPersonId: snap.focusedPersonId,
        focusedEventId: snap.focusedEventId,
        showModernOverlay: snap.showModernOverlay,
        terrain3d: snap.terrain3d,
        camera: latestCameraRef.current,
      })
    }
  }, [])

  const datasetQuery = useQuery({
    queryKey: BIBLE_GRAPH_MAP_QUERY_KEY,
    queryFn: fetchBibleGraphMapDataset,
    enabled: bibleGraph.isActive,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const dataset = datasetQuery.data ?? null

  const atlasIndex = useMemo(() => {
    if (!dataset) return null
    return buildBibleAtlasIndex(dataset)
  }, [dataset])

  const activeEntityFocus = useMemo<AtlasEntityFocus | null>(() => {
    if (!dataset || !atlasIndex) return null
    if (focusedPersonId) {
      return buildAtlasEntityFocus(dataset, atlasIndex, 'person', focusedPersonId)
    }
    if (focusedEventId) {
      return buildAtlasEntityFocus(dataset, atlasIndex, 'event', focusedEventId)
    }
    return null
  }, [dataset, atlasIndex, focusedPersonId, focusedEventId])

  const visiblePlaces = useMemo(() => {
    if (!atlasIndex) return []
    const filtered = filterAtlasPlaces(atlasIndex, {
      selectedEra,
      testament: scopeTestament,
      book: scopeBook,
      category,
    })
    // Ensure selected place & focused entity locations are always rendered on the map
    const seen = new Set(filtered.map((p) => p.id))
    const out = [...filtered]
    if (selectedPlaceId && !seen.has(selectedPlaceId)) {
      const pl = atlasIndex.placeById.get(selectedPlaceId)
      if (pl) {
        out.push(pl)
        seen.add(pl.id)
      }
    }
    if (activeEntityFocus) {
      for (const loc of activeEntityFocus.locations) {
        if (!seen.has(loc.place.id)) {
          out.push(loc.place)
          seen.add(loc.place.id)
        }
      }
    }
    return out
  }, [
    atlasIndex,
    selectedEra,
    scopeTestament,
    scopeBook,
    category,
    selectedPlaceId,
    activeEntityFocus,
  ])

  const selectedPlace = useMemo(() => {
    if (!atlasIndex || !selectedPlaceId) return null
    return atlasIndex.placeById.get(selectedPlaceId) ?? null
  }, [atlasIndex, selectedPlaceId])

  // Fly to initial deep-linked place or fit focused entity locations once index loads
  useEffect(() => {
    if (!atlasIndex) return
    if (pendingEntityFitRef.current && activeEntityFocus && activeEntityFocus.locations.length > 0) {
      pendingEntityFitRef.current = false
      const coords = activeEntityFocus.locations.map((l): [number, number] => [
        l.place.lng,
        l.place.lat,
      ])
      const timer = window.setTimeout(() => {
        mapRef.current?.fitCoordinates(coords)
      }, 280)
      return () => window.clearTimeout(timer)
    }
    if (pendingPlaceFlyRef.current) {
      const pl = atlasIndex.placeById.get(pendingPlaceFlyRef.current)
      if (pl) {
        pendingPlaceFlyRef.current = null
        const timer = window.setTimeout(() => {
          mapRef.current?.flyToPlace(pl.lng, pl.lat, 8)
        }, 280)
        return () => window.clearTimeout(timer)
      }
    }
  }, [atlasIndex, activeEntityFocus])

  // Unified search for Places, People (show their locations), and Events (show their locations)
  const searchMatches = useMemo<MapSearchMatch[]>(() => {
    if (!atlasIndex) return []
    const q = searchQuery.trim().toLowerCase()
    if (q.length < 2) return []

    const scored: Array<{ score: number; match: MapSearchMatch }> = []
    const scoreName = (name: string, refs: number) => {
      const lower = name.toLowerCase()
      if (lower === q) return 1000 + Math.min(200, refs)
      if (lower.startsWith(q)) return 620 + Math.min(200, refs)
      if (lower.includes(` ${q}`)) return 400 + Math.min(180, refs)
      if (lower.includes(q)) return 180 + Math.min(150, refs)
      return 0
    }

    for (const pl of atlasIndex.places) {
      const s = scoreName(pl.name, pl.refs)
      if (s > 0) {
        scored.push({
          score: s + 45,
          match: {
            kind: 'place',
            id: pl.id,
            name: pl.name,
            sub: pl.featureType,
            place: pl,
          },
        })
      }
    }

    for (const person of atlasIndex.people) {
      const s = scoreName(person.name, person.refs)
      if (s > 0) {
        scored.push({
          score: s + 15,
          match: {
            kind: 'person',
            id: person.id,
            name: person.name,
            sub: 'Person · locations',
          },
        })
      }
    }

    for (const ev of atlasIndex.eventsWithLocations) {
      const s = scoreName(ev.name, ev.refs)
      if (s > 0) {
        scored.push({
          score: s,
          match: {
            kind: 'event',
            id: ev.id,
            name: ev.name,
            sub: ev.sub ? `Event · ${ev.sub}` : 'Event · locations',
          },
        })
      }
    }

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, 8).map((item) => item.match)
  }, [atlasIndex, searchQuery])

  const handleBack = () => {
    if (window.history.length > 1) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/timeline' })
    }
  }

  const selectPlace = (place: AtlasPlace, fly = true) => {
    hapticTap()
    setSearchQuery('')
    setSearchFocused(false)
    setSelectedPlaceId(place.id)
    if (fly) {
      mapRef.current?.flyToPlace(place.lng, place.lat)
    }
  }

  const focusEntity = (kind: 'person' | 'event', targetId: string | null) => {
    hapticTap()
    setSearchQuery('')
    setSearchFocused(false)
    if (!targetId) {
      setFocusedPersonId(null)
      setFocusedEventId(null)
      return
    }
    if (kind === 'person' && targetId === focusedPersonId) {
      setFocusedPersonId(null)
      return
    }
    if (kind === 'event' && targetId === focusedEventId) {
      setFocusedEventId(null)
      return
    }

    setSelectedPlaceId(null)
    setFocusedPersonId(kind === 'person' ? targetId : null)
    setFocusedEventId(kind === 'event' ? targetId : null)

    if (dataset && atlasIndex) {
      const built = buildAtlasEntityFocus(dataset, atlasIndex, kind, targetId)
      if (built && built.locations.length > 0) {
        const coords = built.locations.map((l): [number, number] => [l.place.lng, l.place.lat])
        mapRef.current?.fitCoordinates(coords)
      }
    }
  }

  const handleResetView = () => {
    hapticTap()
    latestCameraRef.current = null
    clearLatestAtlasSnapshot(historyKey)
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setCategory('all')
    setSelectedPlaceId(null)
    setFocusedPersonId(null)
    setFocusedEventId(null)
    setTerrain3d(false)
    setSearchQuery('')
    mapRef.current?.resetView()
  }

  const toggleFullscreen = () => {
    hapticTap()
    setIsFullscreen((prev) => !prev)
  }

  if (bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Bible Map" onBack={handleBack} backLabel="Back" />
        <div className="h-[60dvh] min-h-[400px] animate-pulse rounded-2xl border border-border/70 bg-card/60" />
      </div>
    )
  }

  if (!bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Bible Map"
          subtitle="Biblical Atlas & Locations"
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

  const isFiltered =
    selectedEra !== 'all' ||
    Boolean(scopeBook || scopeTestament) ||
    category !== 'all' ||
    Boolean(focusedPersonId || focusedEventId) ||
    Boolean(selectedPlaceId)

  const renderQuickPeopleFilter = () => (
    <div
      role="group"
      aria-label="Filter locations by biblical person"
      className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <span className="inline-flex shrink-0 items-center gap-1 pr-0.5 text-xs font-medium text-muted-foreground">
        <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span className="hidden sm:inline">People:</span>
      </span>
      {QUICK_MAP_PEOPLE.map((person) => {
        const active = focusedPersonId === person.id
        return (
          <button
            key={person.id}
            type="button"
            aria-pressed={active}
            onClick={() => focusEntity('person', person.id)}
            className={cn(
              'inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'border-primary/50 bg-primary/15 text-primary'
                : 'border-border/80 bg-card/70 text-foreground hover:bg-accent',
            )}
          >
            <span>{person.label}</span>
          </button>
        )
      })}
    </div>
  )

  const renderFilterSearchRow = () => (
    <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
      <TimelineEraPicker
        selectedEra={selectedEra}
        onSelectEra={(era) => {
          setSelectedEra(era)
          if (era !== 'all' && atlasIndex) {
            const matching = filterAtlasPlaces(atlasIndex, {
              selectedEra: era,
              testament: scopeTestament,
              book: scopeBook,
              category,
            })
            if (matching.length > 0) {
              mapRef.current?.fitCoordinates(matching.map((p) => [p.lng, p.lat]))
            }
          }
        }}
      />

      <SearchScopePicker
        testament={scopeTestament}
        scopedBook={scopedBookObj}
        dialogTitle="Filter Map by Book"
        dialogDescription="Show biblical places connected to a testament or a specific book of Scripture."
        onSelectScope={({ testament, book }) => {
          setScopeTestament(testament)
          setScopeBook(book)
          if ((testament || book) && atlasIndex) {
            const matching = filterAtlasPlaces(atlasIndex, {
              selectedEra,
              testament,
              book,
              category,
            })
            if (matching.length > 0) {
              mapRef.current?.fitCoordinates(matching.map((p) => [p.lng, p.lat]))
            }
          }
        }}
      />

      <div className="relative min-w-[190px] flex-1 lg:w-68 lg:flex-none">
        <SearchInput
          value={searchQuery}
          onValueChange={setSearchQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setSearchFocused(false), 160)
          }}
          placeholder="Search place, person, or event…"
          aria-label="Search biblical places, people, or events"
        />
        {searchFocused && searchMatches.length > 0 && (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg">
            {searchMatches.map((item) => (
              <button
                key={`${item.kind}:${item.id}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (item.kind === 'place') {
                    selectPlace(item.place, true)
                  } else {
                    focusEntity(item.kind, item.id)
                  }
                }}
                className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.kind === 'place' ? (
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                  ) : item.kind === 'person' ? (
                    <User className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  ) : (
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  )}
                  <span className="truncate font-medium text-foreground">{item.name}</span>
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{item.sub}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  const renderPlaceInspector = (place: AtlasPlace) => {
    const eraLabel = ERA_LABEL_BY_ID.get(place.era)
    return (
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="gap-1.5 px-2 py-0.5 text-[11px] font-medium">
                <span
                  className={cn('h-2 w-2 rounded-full', CATEGORY_DOT_CLASS[place.category])}
                  aria-hidden="true"
                />
                <span>{place.featureType}</span>
              </Badge>
              {place.refs > 0 && (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {place.refs} {place.refs === 1 ? 'verse' : 'verses'}
                </span>
              )}
            </div>
            <h2 className="font-serif text-lg font-semibold leading-snug text-foreground">
              {place.name}
            </h2>
            <p className="text-xs text-muted-foreground">
              {[formatAtlasCoords(place.lat, place.lng), eraLabel].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Close place inspector"
            onClick={() => {
              hapticTap()
              setSelectedPlaceId(null)
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 flex-1 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              hapticTap()
              persistSnapshot()
            }}
          >
            <Link to="/bible/graph" search={{ focus: place.id }}>
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>In Graph</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 flex-1 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              hapticTap()
              persistSnapshot()
            }}
          >
            <Link to="/bible/graph/$type/$id" params={{ type: 'places', id: place.id }}>
              <span>Full entry</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {place.events.length > 0 && (
          <div className="space-y-1.5 border-t border-border/70 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Events Here ({place.events.length})
            </p>
            <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
              {place.events.slice(0, 14).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => focusEntity('event', ev.id)}
                    title={`Highlight all locations for ${ev.name}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left transition-colors hover:text-primary"
                  >
                    <Calendar className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate font-medium">{ev.name}</span>
                  </button>
                  <Link
                    to="/bible/timeline"
                    search={{ era: ev.era, event: ev.id }}
                    onClick={() => {
                      hapticTap()
                      persistSnapshot()
                    }}
                    title="Open in Timeline"
                    className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))}
              {place.events.length > 14 && (
                <p className="px-1 text-[11px] text-muted-foreground">
                  +{place.events.length - 14} more in Full entry
                </p>
              )}
            </div>
          </div>
        )}

        {(place.peopleBorn.length > 0 || place.peopleDied.length > 0) && (
          <div className="space-y-1.5 border-t border-border/70 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Born &amp; Died Here
            </p>
            <div className="flex flex-wrap gap-1.5">
              {place.peopleBorn.map((p) => (
                <button
                  key={`born:${p.id}`}
                  type="button"
                  onClick={() => focusEntity('person', p.id)}
                  title={`Show all locations for ${p.name}`}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  <User className="h-3 w-3 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>{p.name}</span>
                  <span className="text-[10px] text-muted-foreground">· born</span>
                </button>
              ))}
              {place.peopleDied.map((p) => (
                <button
                  key={`died:${p.id}`}
                  type="button"
                  onClick={() => focusEntity('person', p.id)}
                  title={`Show all locations for ${p.name}`}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  <User className="h-3 w-3 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>{p.name}</span>
                  <span className="text-[10px] text-muted-foreground">· died</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {place.peopleActive.length > 0 && (
          <div className="space-y-1.5 border-t border-border/70 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              People Associated Here
            </p>
            <div className="flex flex-wrap gap-1.5">
              {place.peopleActive.slice(0, 12).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => focusEntity('person', p.id)}
                  title={`Show all locations for ${p.name}`}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <User className="h-3 w-3 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {place.books.length > 0 && (
          <div className="space-y-1.5 border-t border-border/70 pt-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              <span>Books ({place.books.length})</span>
            </p>
            <div className="flex flex-wrap gap-1">
              {place.books.slice(0, 10).map((code) => {
                const bookObj = getBibleBook(code)
                const isActiveBook = scopeBook === code
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      hapticTap()
                      setScopeTestament(undefined)
                      setScopeBook(isActiveBook ? undefined : code)
                    }}
                    className={cn(
                      'inline-flex min-h-6 cursor-pointer items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                      isActiveBook
                        ? 'border-primary/50 bg-primary/15 text-primary'
                        : 'border-border/70 bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {bookObj?.name ?? code}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderEntityLocationsInspector = (focus: AtlasEntityFocus) => {
    const isPerson = focus.kind === 'person'
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
              {isPerson ? (
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{isPerson ? 'Person Locations' : 'Event Locations'}</span>
            </div>
            <h2 className="font-serif text-lg font-semibold leading-snug text-foreground">
              {focus.title}
            </h2>
            <p className="text-xs text-muted-foreground">{focus.subtitle}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Clear focused locations"
            onClick={() => focusEntity(focus.kind, null)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 flex-1 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              hapticTap()
              mapRef.current?.fitCoordinates(
                focus.locations.map((l): [number, number] => [l.place.lng, l.place.lat]),
              )
            }}
          >
            <Scan className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Fit all</span>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 flex-1 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              hapticTap()
              persistSnapshot()
            }}
          >
            {isPerson ? (
              <Link to="/bible/graph/$type/$id" params={{ type: 'people', id: focus.id }}>
                <span>Full entry</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link to="/bible/timeline" search={{ era: focus.era, event: focus.id }}>
                <span>In Timeline</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </Button>
        </div>

        {/* Associated Locations List */}
        <div className="max-h-72 space-y-1.5 overflow-y-auto border-t border-border/70 pt-3 pr-0.5">
          {focus.locations.map(({ place, events, note }) => (
            <button
              key={place.id}
              type="button"
              onClick={() => selectPlace(place, true)}
              className="w-full cursor-pointer rounded-xl border border-border/75 bg-background/75 p-2.5 text-left transition-colors hover:bg-accent"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      'h-2.5 w-2.5 shrink-0 rounded-full',
                      CATEGORY_DOT_CLASS[place.category],
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate font-serif text-sm font-semibold text-foreground">
                    {place.name}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {place.featureType}
                </span>
              </div>
              {note && <p className="mt-0.5 pl-4.5 text-[11px] font-medium text-primary">{note}</p>}
              {events.length > 0 && (
                <p className="mt-1 line-clamp-2 pl-4.5 text-[11px] text-muted-foreground">
                  {events
                    .slice(0, 3)
                    .map((ev) => ev.name)
                    .join(' · ')}
                  {events.length > 3 ? ` (+${events.length - 3} more)` : ''}
                </p>
              )}
            </button>
          ))}
        </div>
      </div>
    )
  }

  const activeInspectorContent = selectedPlace
    ? renderPlaceInspector(selectedPlace)
    : activeEntityFocus
      ? renderEntityLocationsInspector(activeEntityFocus)
      : null

  return (
    <div className="space-y-3.5 pb-6">
      <PageHeader
        title="Bible Map"
        subtitle="Biblical Atlas & Locations"
        onBack={handleBack}
        backLabel="Back"
        actions={
          <div className="flex items-center gap-1">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                hapticTap()
                persistSnapshot()
              }}
            >
              <Link to="/bible/graph">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Graph</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              aria-label="Enter fullscreen mode"
              title="Fullscreen"
              onClick={toggleFullscreen}
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        }
      />

      {/* Inline Controls */}
      {!isFullscreen && (
        <div className="space-y-2.5">
          {renderQuickPeopleFilter()}
          {renderFilterSearchRow()}
        </div>
      )}

      {/* Map Surface (inline card or full-viewport overlay without unmounting MapLibre) */}
      <div
        className={cn(
          isFullscreen
            ? 'fixed inset-0 z-[45] flex flex-col bg-background'
            : 'relative overflow-hidden rounded-2xl border border-border/80 bg-card/75 shadow-xs',
        )}
      >
        {isFullscreen && (
          <div className="z-30 flex flex-col gap-2 border-b border-border/75 bg-card/92 px-3 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] backdrop-blur-md sm:px-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">{renderQuickPeopleFilter()}</div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0 gap-1.5 px-2.5 text-xs"
                aria-label="Exit fullscreen mode"
                onClick={toggleFullscreen}
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Exit</span>
              </Button>
            </div>
            {renderFilterSearchRow()}
          </div>
        )}

        {datasetQuery.isPending ? (
          <div
            className={cn(
              'flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground',
              isFullscreen
                ? 'min-h-0 flex-1'
                : 'h-[58dvh] min-h-[400px] sm:h-[68dvh] sm:min-h-[540px]',
            )}
          >
            <Compass className="h-6 w-6 animate-pulse text-primary/70" aria-hidden="true" />
            <span>Loading Biblical Atlas…</span>
          </div>
        ) : datasetQuery.isError || !atlasIndex ? (
          <div
            className={cn(
              'flex flex-col items-center justify-center gap-3 px-4 text-center',
              isFullscreen ? 'min-h-0 flex-1' : 'h-[48dvh] min-h-[340px]',
            )}
          >
            <p className="text-sm text-muted-foreground">
              Could not load the Biblical Atlas dataset.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void datasetQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div
            key="bible-atlas-map-stage"
            className={cn(
              'relative w-full',
              isFullscreen
                ? 'min-h-0 flex-1'
                : 'h-[58dvh] min-h-[400px] sm:h-[68dvh] sm:min-h-[540px]',
            )}
          >
            <BibleAtlasCanvas
              ref={mapRef}
              places={visiblePlaces}
              selectedPlaceId={selectedPlaceId}
              highlightedPlaceIds={activeEntityFocus?.locationIdSet ?? null}
              showModernOverlay={showModernOverlay}
              terrain3d={terrain3d}
              initialCamera={initialContext.camera}
              onSelectPlace={(id) => {
                if (id) hapticTap()
                setSelectedPlaceId(id)
                if (id && atlasIndex) {
                  const pl = atlasIndex.placeById.get(id)
                  if (pl) mapRef.current?.flyToPlace(pl.lng, pl.lat)
                }
              }}
              onCameraChange={(cam) => {
                latestCameraRef.current = cam
                persistSnapshot(cam)
              }}
              className="h-full w-full"
            />

            {/* Top-left Status Badge */}
            <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-96px)] flex-col items-start gap-1.5">
              <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-2xs backdrop-blur-sm">
                <span className="tabular-nums text-foreground">
                  {activeEntityFocus
                    ? `${activeEntityFocus.locations.length} locations for ${activeEntityFocus.title}`
                    : `${visiblePlaces.length} biblical sites`}
                </span>
                {terrain3d && <span className="text-primary">· 3D Terrain</span>}
                {showModernOverlay && <span>· Modern overlay</span>}
              </div>

              {activeEntityFocus && selectedPlace && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setSelectedPlaceId(null)
                  }}
                  className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-[11px] font-medium text-primary shadow-2xs backdrop-blur-sm hover:bg-primary/20"
                >
                  {activeEntityFocus.kind === 'person' ? (
                    <User className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>Back to {activeEntityFocus.title}</span>
                </button>
              )}
            </div>

            {/* Desktop Floating Inspector */}
            {activeInspectorContent && (
              <div className="hidden lg:block">
                <div className="absolute right-3 top-3 z-20 max-h-[calc(100%-76px)] w-84 overflow-y-auto rounded-xl border border-border/85 bg-card/95 p-4 shadow-lg backdrop-blur-md">
                  {activeInspectorContent}
                </div>
              </div>
            )}

            {/* Mobile Floating Inspector inside Fullscreen */}
            {isFullscreen && activeInspectorContent && (
              <div className="lg:hidden">
                <div className="absolute inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-20 max-h-[44dvh] overflow-y-auto rounded-xl border border-border/85 bg-card/95 p-4 shadow-lg backdrop-blur-md">
                  {activeInspectorContent}
                </div>
              </div>
            )}

            {/* Bottom-right Map Controls */}
            <div
              className={cn(
                'absolute right-3 z-10 flex items-center gap-1 rounded-xl border border-border/80 bg-card/90 p-1 shadow-xs backdrop-blur-sm',
                isFullscreen
                  ? 'bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))]'
                  : 'bottom-3',
              )}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-8 sm:w-8"
                aria-label="Zoom in"
                title="Zoom in"
                onClick={() => {
                  hapticTap()
                  mapRef.current?.zoomIn()
                }}
              >
                <Plus className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-8 sm:w-8"
                aria-label="Zoom out"
                title="Zoom out"
                onClick={() => {
                  hapticTap()
                  mapRef.current?.zoomOut()
                }}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-8 sm:w-8"
                aria-label="Fit visible places"
                title="Fit visible places"
                onClick={() => {
                  hapticTap()
                  const coords = activeEntityFocus
                    ? activeEntityFocus.locations.map((l): [number, number] => [
                        l.place.lng,
                        l.place.lat,
                      ])
                    : visiblePlaces.map((p): [number, number] => [p.lng, p.lat])
                  if (coords.length > 0) mapRef.current?.fitCoordinates(coords)
                  else mapRef.current?.resetView()
                }}
              >
                <Scan className="h-3.5 w-3.5" />
              </Button>
              <span className="mx-0.5 h-4 w-px bg-border/80" aria-hidden="true" />
              <Button
                type="button"
                variant={terrain3d ? 'secondary' : 'ghost'}
                size="icon"
                className={cn('h-9 w-9 sm:h-8 sm:w-8', terrain3d && 'text-primary')}
                aria-pressed={terrain3d}
                aria-label="Toggle 3D terrain relief"
                title={terrain3d ? 'Disable 3D terrain' : 'Enable 3D terrain'}
                onClick={() => {
                  hapticTap()
                  setTerrain3d((prev) => !prev)
                }}
              >
                <Mountain className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant={showModernOverlay ? 'secondary' : 'ghost'}
                size="icon"
                className={cn('h-9 w-9 sm:h-8 sm:w-8', showModernOverlay && 'text-primary')}
                aria-pressed={showModernOverlay}
                aria-label="Toggle modern borders and city labels"
                title={
                  showModernOverlay ? 'Hide modern borders & labels' : 'Show modern borders & labels'
                }
                onClick={() => {
                  hapticTap()
                  setShowModernOverlay((prev) => !prev)
                }}
              >
                <Globe className="h-3.5 w-3.5" />
              </Button>
              {isFiltered && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 text-primary sm:h-8 sm:w-8"
                  aria-label="Reset map view and filters"
                  title="Reset view"
                  onClick={handleResetView}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
              <span className="mx-0.5 h-4 w-px bg-border/80" aria-hidden="true" />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-8 sm:w-8"
                aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'}
                title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'}
                onClick={toggleFullscreen}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Inspector Card (inline mode, below map so touch panning stays unobstructed) */}
      {!isFullscreen && activeInspectorContent && (
        <Card className="lg:hidden">
          <CardContent className="p-4">{activeInspectorContent}</CardContent>
        </Card>
      )}

      {/* Interactive Feature Category Filter / Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div
          role="group"
          aria-label="Filter by place type"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => {
              hapticTap()
              setCategory('all')
            }}
            className={cn(
              'inline-flex min-h-7 cursor-pointer items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
              category === 'all'
                ? 'border-primary/45 bg-primary/12 text-primary'
                : 'border-border/80 bg-card/60 text-muted-foreground hover:text-foreground',
            )}
          >
            All Sites
          </button>
          {ATLAS_FEATURE_CATEGORIES.map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  hapticTap()
                  setCategory(active ? 'all' : cat.id)
                }}
                className={cn(
                  'inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary/45 bg-primary/12 text-foreground'
                    : 'border-border/80 bg-card/60 text-muted-foreground hover:text-foreground',
                )}
              >
                <span
                  className={cn('h-2 w-2 rounded-full', CATEGORY_DOT_CLASS[cat.id])}
                  aria-hidden="true"
                />
                <span>{cat.label}</span>
              </button>
            )
          })}
        </div>
        <span className="text-[11px] text-muted-foreground">
          OpenFreeMap · AWS Terrain · Theographic
        </span>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Clock,
  Compass,
  GitBranch,
  Globe,
  Info,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  Scan,
  SlidersHorizontal,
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
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import { ExplorerBottomSheet } from '@/features/bible/components/ExplorerBottomSheet'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import { TimelineEraPicker } from '@/features/bible/components/TimelineEraPicker'
import { getBibleBook, type Testament } from '@/features/bible/data/bibleBooks'
import { useBibleGraph, useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import { usePreventViewportZoom } from '@/features/bible/hooks/usePreventViewportZoom'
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
  classifyFeatureCategory,
  filterAtlasPlaces,
  formatAtlasCoords,
} from '@/features/bible/lib/bibleAtlas'
import {
  ATLAS_CATEGORY_DOT_CLASS,
  getBibleEntityMeta,
} from '@/features/bible/lib/bibleEntityTheme'
import {
  BIBLE_GRAPH_MAP_QUERY_KEY,
  fetchBibleGraphMapDataset,
} from '@/features/bible/lib/bibleGraphMap'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

const ERA_LABEL_BY_ID = new Map(BIBLICAL_ERAS.map((era) => [era.id, era.label]))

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

  usePreventViewportZoom(bibleGraph.isActive)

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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [storyArcsOpen, setStoryArcsOpen] = useState(false)
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false)
  const [attribOpen, setAttribOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const attribContainerRef = useRef<HTMLDivElement | null>(null)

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

  // Lock background scroll while full-bleed map is active & support Escape to dismiss popovers/selection
  useEffect(() => {
    if (!bibleGraph.isActive) return
    const unlock = lockBodyScroll()
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      if (filtersOpen || storyArcsOpen || mobileControlsOpen || attribOpen) {
        e.preventDefault()
        setFiltersOpen(false)
        setStoryArcsOpen(false)
        setMobileControlsOpen(false)
        setAttribOpen(false)
      } else if (selectedPlaceId) {
        e.preventDefault()
        setSelectedPlaceId(null)
      } else if (focusedPersonId || focusedEventId) {
        e.preventDefault()
        setFocusedPersonId(null)
        setFocusedEventId(null)
      }
    }
    const handlePointerDown = (e: PointerEvent) => {
      if (!attribOpen) return
      if (e.target instanceof Node && !attribContainerRef.current?.contains(e.target)) {
        setAttribOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      unlock()
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [
    bibleGraph.isActive,
    filtersOpen,
    storyArcsOpen,
    mobileControlsOpen,
    attribOpen,
    selectedPlaceId,
    focusedPersonId,
    focusedEventId,
  ])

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

  // Support deep-linking from any geocoded biblical place in BibleEntityPage even if it's outside the top atlas index
  const missingSelectedPlaceId =
    atlasIndex && selectedPlaceId && !atlasIndex.placeById.has(selectedPlaceId)
      ? selectedPlaceId
      : null

  const fallbackPlaceQuery = useTheographicEntity(
    'places',
    missingSelectedPlaceId ?? '',
    Boolean(missingSelectedPlaceId) && bibleGraph.isActive,
  )

  const fallbackSelectedPlace = useMemo<AtlasPlace | null>(() => {
    const payload = fallbackPlaceQuery.data
    if (!payload || payload.type !== 'places') return null
    const place = payload.data
    if (typeof place.latitude !== 'number' || typeof place.longitude !== 'number') return null
    const books = Array.from(
      new Set((place.references ?? []).map((ref) => ref.book).filter(Boolean)),
    )
    return {
      id: place.id,
      name: place.name,
      lat: place.latitude,
      lng: place.longitude,
      era: 'divided-kingdom',
      refs: place.references?.length ?? 0,
      featureType: place.featureType ?? 'Biblical Site',
      category: classifyFeatureCategory(place.featureType),
      books,
      events: (place.events ?? []).map((ev) => ({
        id: ev.id,
        name: ev.name ?? ev.id,
        type: 'event',
        era: 'divided-kingdom',
        refs: 0,
      })),
      peopleBorn: (place.peopleBorn ?? []).map((p) => ({
        id: p.id,
        name: p.name ?? p.id,
        type: 'person',
        era: 'divided-kingdom',
        refs: 0,
      })),
      peopleDied: (place.peopleDied ?? []).map((p) => ({
        id: p.id,
        name: p.name ?? p.id,
        type: 'person',
        era: 'divided-kingdom',
        refs: 0,
      })),
      peopleActive: [],
      groupsActive: [],
      parentPlaces: [],
      childPlaces: [],
    }
  }, [fallbackPlaceQuery.data])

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

  const storyArcPath = useMemo<ReadonlyArray<[number, number]> | null>(() => {
    if (!activeEntityFocus?.isStoryArc || activeEntityFocus.locations.length < 2) return null
    return activeEntityFocus.locations.map((loc): [number, number] => [
      loc.place.lng,
      loc.place.lat,
    ])
  }, [activeEntityFocus])

  const selectedPlace = useMemo(() => {
    if (!selectedPlaceId) return null
    const indexed = atlasIndex?.placeById.get(selectedPlaceId)
    if (indexed) return indexed
    if (fallbackSelectedPlace && fallbackSelectedPlace.id === selectedPlaceId) {
      return fallbackSelectedPlace
    }
    return null
  }, [atlasIndex, selectedPlaceId, fallbackSelectedPlace])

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
    if (selectedPlace && !seen.has(selectedPlace.id)) {
      out.push(selectedPlace)
      seen.add(selectedPlace.id)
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
    selectedPlace,
    activeEntityFocus,
  ])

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
      const pl =
        atlasIndex.placeById.get(pendingPlaceFlyRef.current) ??
        (selectedPlace && selectedPlace.id === pendingPlaceFlyRef.current ? selectedPlace : null)
      if (pl) {
        pendingPlaceFlyRef.current = null
        const timer = window.setTimeout(() => {
          mapRef.current?.flyToPlace(pl.lng, pl.lat, 8)
        }, 280)
        return () => window.clearTimeout(timer)
      }
    }
  }, [atlasIndex, activeEntityFocus, selectedPlace])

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
    setFiltersOpen(false)
    setStoryArcsOpen(false)
    setMobileControlsOpen(false)
    setSearchQuery('')
    mapRef.current?.resetView()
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

  const activeFilterCount =
    (selectedEra !== 'all' ? 1 : 0) + (scopeBook || scopeTestament ? 1 : 0)
  const mobileActiveControlCount =
    activeFilterCount + (category !== 'all' ? 1 : 0) + (activeEntityFocus?.isStoryArc ? 1 : 0)

  const renderFilterPickers = () => (
    <div className="flex flex-wrap items-center gap-2">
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
    </div>
  )

  const renderCategoryPills = () => (
    <div
      role="group"
      aria-label="Filter by place type"
      className="pointer-events-auto flex touch-pan-x items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        aria-pressed={category === 'all'}
        onClick={() => {
          hapticTap()
          setCategory('all')
        }}
        className={cn(
          'inline-flex min-h-8 shrink-0 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium shadow-xs backdrop-blur-md transition-colors',
          category === 'all'
            ? 'border-primary/50 bg-card/95 text-primary'
            : 'border-border/75 bg-card/80 text-muted-foreground hover:bg-card/95 hover:text-foreground',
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
              'inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium shadow-xs backdrop-blur-md transition-colors',
              active
                ? 'border-primary/50 bg-card/95 text-foreground'
                : 'border-border/75 bg-card/80 text-muted-foreground hover:bg-card/95 hover:text-foreground',
            )}
          >
            <span
              className={cn('h-2 w-2 rounded-full', ATLAS_CATEGORY_DOT_CLASS[cat.id])}
              aria-hidden="true"
            />
            <span>{cat.label}</span>
          </button>
        )
      })}
    </div>
  )

  const renderPlaceSummary = (place: AtlasPlace, showCloseButton: boolean) => {
    const eraLabel = ERA_LABEL_BY_ID.get(place.era)
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="gap-1.5 px-2 py-0.5 text-[11px] font-medium">
                <span
                  className={cn('h-2 w-2 rounded-full', ATLAS_CATEGORY_DOT_CLASS[place.category])}
                  aria-hidden="true"
                />
                <span>{place.featureType}</span>
              </Badge>
              {place.refs > 0 && (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {place.refs} {place.refs === 1 ? 'verse' : 'verses'}
                </span>
              )}
              {place.events.length > 0 && (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  · {place.events.length} {place.events.length === 1 ? 'event' : 'events'}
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
          {showCloseButton && (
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
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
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
            className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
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
      </div>
    )
  }

  const renderPlaceDetails = (place: AtlasPlace) => (
    <div className="space-y-3.5">
      {place.events.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Events Here ({place.events.length})
          </p>
          <div className="space-y-1">
            {place.events.slice(0, 14).map((ev) => (
              <div
                key={ev.id}
                className="flex min-h-9 items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => focusEntity('event', ev.id)}
                  title={`Highlight all locations for ${ev.name}`}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left transition-colors hover:text-primary"
                >
                  <BibleEntityIcon type="event" className="h-3 w-3" />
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
                  className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
              >
                <BibleEntityIcon type="person" className="h-3 w-3" />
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
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
              >
                <BibleEntityIcon type="person" className="h-3 w-3" />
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
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              >
                <BibleEntityIcon type="person" className="h-3 w-3" />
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
          <div className="flex flex-wrap gap-1.5">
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
                    'inline-flex min-h-7 cursor-pointer items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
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

  const renderEntityFocusSummary = (focus: AtlasEntityFocus, showCloseButton: boolean) => {
    const isPerson = focus.kind === 'person'
    const focusMeta = getBibleEntityMeta(focus.kind)
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div
              className={cn(
                'flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider',
                focusMeta.textClass,
              )}
            >
              <BibleEntityIcon type={focus.kind} className="h-3.5 w-3.5" />
              <span>
                {isPerson
                  ? 'Person Locations'
                  : focus.isStoryArc
                    ? 'Story Arc'
                    : 'Event Locations'}
              </span>
            </div>
            <h2 className="font-serif text-lg font-semibold leading-snug text-foreground">
              {focus.title}
            </h2>
            <p className="text-xs text-muted-foreground">{focus.subtitle}</p>
          </div>
          {showCloseButton && (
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
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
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
          {focus.isStoryArc && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
              onClick={() => {
                hapticTap()
                persistSnapshot()
              }}
            >
              <Link to="/bible/graph" search={{ focus: focus.id, isolate: true }}>
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <span>In Graph</span>
              </Link>
            </Button>
          )}
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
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
                <span>Timeline</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </Button>
        </div>
      </div>
    )
  }

  const renderEntityFocusDetails = (focus: AtlasEntityFocus) => (
    <div className="space-y-1.5">
      {focus.isStoryArc && (
        <p className="px-0.5 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Locations in Chronological Order
        </p>
      )}
      {focus.locations.map(({ place, events, note }, idx) => (
        <button
          key={place.id}
          type="button"
          onClick={() => selectPlace(place, true)}
          className="w-full cursor-pointer rounded-xl border border-border/75 bg-background/75 p-2.5 text-left transition-colors hover:bg-accent"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              {focus.isStoryArc ? (
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-entity-event/14 text-[10px] font-semibold tabular-nums text-entity-event">
                  {idx + 1}
                </span>
              ) : (
                <span
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    ATLAS_CATEGORY_DOT_CLASS[place.category],
                  )}
                  aria-hidden="true"
                />
              )}
              <span className="truncate font-serif text-sm font-semibold text-foreground">
                {place.name}
              </span>
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">{place.featureType}</span>
          </div>
          {note && (
            <p className={cn('mt-0.5 text-[11px] font-medium text-primary', focus.isStoryArc ? 'pl-7' : 'pl-4.5')}>
              {note}
            </p>
          )}
          {events.length > 0 && (
            <p
              className={cn(
                'mt-1 line-clamp-2 text-[11px] text-muted-foreground',
                focus.isStoryArc ? 'pl-7' : 'pl-4.5',
              )}
            >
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
  )

  const hasActiveInspector = Boolean(selectedPlace || activeEntityFocus)
  const inspectorTitle = selectedPlace
    ? selectedPlace.name
    : (activeEntityFocus?.title ?? 'Location details')
  const inspectorKey = selectedPlace
    ? `place:${selectedPlace.id}`
    : activeEntityFocus
      ? `${activeEntityFocus.kind}:${activeEntityFocus.id}`
      : null

  const closeActiveInspector = () => {
    if (selectedPlace) {
      setSelectedPlaceId(null)
    } else if (activeEntityFocus) {
      focusEntity(activeEntityFocus.kind, null)
    }
  }

  const graphSwitchSearch = selectedPlace
    ? { focus: selectedPlace.id }
    : focusedPersonId
      ? { focus: focusedPersonId }
      : focusedEventId
        ? {
            focus: focusedEventId,
            ...(activeEntityFocus?.isStoryArc ? { isolate: true } : {}),
          }
        : {
            ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
            ...(scopeBook ? { book: scopeBook } : {}),
            ...(!scopeBook && scopeTestament ? { testament: scopeTestament } : {}),
          }

  const timelineSwitchSearch = focusedEventId
    ? {
        ...(activeEntityFocus?.era ? { era: activeEntityFocus.era } : {}),
        event: focusedEventId,
      }
    : selectedPlace && selectedPlace.events.length > 0
      ? {
          era: selectedPlace.events[0]!.era,
          event: selectedPlace.events[0]!.id,
        }
      : {
          ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
        }

  return (
    <div className="fixed inset-0 z-[45] touch-none overflow-hidden bg-background">
      {/* Full-bleed Interactive Map Canvas */}
      {datasetQuery.isPending ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
          <Compass className="h-6 w-6 animate-pulse text-primary/70" aria-hidden="true" />
          <span>Loading Biblical Atlas…</span>
        </div>
      ) : datasetQuery.isError || !atlasIndex ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center">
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
        <BibleAtlasCanvas
          ref={mapRef}
          places={visiblePlaces}
          selectedPlaceId={selectedPlaceId}
          highlightedPlaceIds={activeEntityFocus?.locationIdSet ?? null}
          storyArcPath={storyArcPath}
          showModernOverlay={showModernOverlay}
          terrain3d={terrain3d}
          initialCamera={initialContext.camera}
          onSelectPlace={(id) => {
            if (id) hapticTap()
            setMobileControlsOpen(false)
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
      )}

      {/* Minimal Floating Top Overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-lg">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                hapticTap()
                handleBack()
              }}
              aria-label="Back"
              title="Back"
              className="h-10 w-10 shrink-0 rounded-full border border-border/80 bg-card/88 text-foreground shadow-md backdrop-blur-md hover:bg-card"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Button>

            <div className="relative min-w-0 flex-1">
              <SearchInput
                value={searchQuery}
                onValueChange={setSearchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => {
                  window.setTimeout(() => setSearchFocused(false), 160)
                }}
                placeholder="Search…"
                aria-label="Search biblical places, people, or events"
                className="h-10 rounded-full border-border/80 bg-card/88 shadow-md backdrop-blur-md"
              />
              {searchFocused && searchMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-border/85 bg-popover/96 p-1.5 shadow-xl backdrop-blur-md">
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
                      className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <BibleEntityIcon type={item.kind} className="h-3.5 w-3.5" />
                        <span className="truncate font-medium text-foreground">{item.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{item.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Consolidated Controls Trigger */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={mobileControlsOpen}
              aria-label="Open map controls, filters, and story arcs"
              onClick={() => {
                hapticTap()
                setMobileControlsOpen((prev) => !prev)
              }}
              className={cn(
                'relative h-10 w-10 shrink-0 rounded-full border border-border/80 bg-card/88 text-foreground shadow-md backdrop-blur-md hover:bg-card sm:hidden',
                (mobileControlsOpen || mobileActiveControlCount > 0) &&
                  'border-primary/50 text-primary',
              )}
            >
              {mobileControlsOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              )}
              {!mobileControlsOpen && mobileActiveControlCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground shadow-xs">
                  {mobileActiveControlCount}
                </span>
              )}
            </Button>

            {/* Desktop Individual Controls */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={filtersOpen}
              aria-label="Toggle Era and Book filters"
              onClick={() => {
                hapticTap()
                setStoryArcsOpen(false)
                setFiltersOpen((prev) => !prev)
              }}
              className={cn(
                'hidden h-10 shrink-0 gap-1.5 rounded-full border border-border/80 bg-card/88 px-3 text-xs shadow-md backdrop-blur-md hover:bg-card sm:inline-flex',
                (filtersOpen || activeFilterCount > 0) && 'border-primary/50 text-primary',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground">
                  {activeFilterCount}
                </span>
              )}
            </Button>

            {atlasIndex && atlasIndex.storyArcs.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={storyArcsOpen}
                aria-label="Browse biblical story arcs"
                title="Story Arcs"
                onClick={() => {
                  hapticTap()
                  setFiltersOpen(false)
                  setStoryArcsOpen((prev) => !prev)
                }}
                className={cn(
                  'hidden h-10 shrink-0 gap-1.5 rounded-full border border-border/80 bg-card/88 px-3 text-xs shadow-md backdrop-blur-md hover:bg-card sm:inline-flex',
                  (storyArcsOpen || activeEntityFocus?.isStoryArc) &&
                    'border-entity-event/50 text-entity-event',
                )}
              >
                <BibleEntityIcon type="event" className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Story Arcs</span>
              </Button>
            )}
          </div>

          <div className="pointer-events-auto hidden shrink-0 items-center gap-1.5 sm:flex">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-10 shrink-0 gap-1.5 rounded-full border border-border/80 bg-card/88 px-3 text-xs text-foreground shadow-md backdrop-blur-md hover:bg-card"
              onClick={() => {
                hapticTap()
                persistSnapshot()
              }}
            >
              <Link
                to="/bible/timeline"
                search={timelineSwitchSearch}
                aria-label="Switch to Timeline"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Timeline</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-10 shrink-0 gap-1.5 rounded-full border border-border/80 bg-card/88 px-3 text-xs text-foreground shadow-md backdrop-blur-md hover:bg-card"
              onClick={() => {
                hapticTap()
                persistSnapshot()
              }}
            >
              <Link
                to="/bible/graph"
                search={graphSwitchSearch}
                aria-label="Switch to Bible Graph"
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Graph</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Mobile Consolidated Controls Panel */}
        {mobileControlsOpen && (
          <div className="pointer-events-auto mt-2 max-h-[calc(100dvh-6rem)] touch-pan-y space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-border/80 bg-card/95 p-3 shadow-xl backdrop-blur-md sm:hidden">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Filters
                </p>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap()
                      setSelectedEra('all')
                      setScopeTestament(undefined)
                      setScopeBook(undefined)
                    }}
                    className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                )}
              </div>
              {renderFilterPickers()}
            </div>

            <div className="space-y-1.5 border-t border-border/65 pt-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Place Types
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={category === 'all'}
                  onClick={() => {
                    hapticTap()
                    setCategory('all')
                  }}
                  className={cn(
                    'inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    category === 'all'
                      ? 'border-primary/50 bg-primary/12 text-primary'
                      : 'border-border/80 bg-background/70 text-muted-foreground hover:text-foreground',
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
                        'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-primary/50 bg-primary/12 text-foreground'
                          : 'border-border/80 bg-background/70 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span
                        className={cn('h-2 w-2 rounded-full', ATLAS_CATEGORY_DOT_CLASS[cat.id])}
                        aria-hidden="true"
                      />
                      <span>{cat.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {atlasIndex && atlasIndex.storyArcs.length > 0 && (
              <div className="space-y-1.5 border-t border-border/65 pt-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Story Arcs
                  </p>
                  {activeEntityFocus?.isStoryArc && (
                    <button
                      type="button"
                      onClick={() => {
                        focusEntity('event', null)
                        setMobileControlsOpen(false)
                      }}
                      className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="max-h-48 space-y-1 overflow-y-auto overscroll-contain">
                  {atlasIndex.storyArcs.map((arc) => {
                    const isActive = focusedEventId === arc.id
                    return (
                      <button
                        key={arc.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          setMobileControlsOpen(false)
                          focusEntity('event', arc.id)
                        }}
                        className={cn(
                          'flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors',
                          isActive
                            ? 'border-entity-event/45 bg-entity-event/12 text-foreground'
                            : 'border-transparent hover:bg-accent',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <BibleEntityIcon type="event" className="h-3.5 w-3.5" />
                          <span className="truncate font-medium text-foreground">{arc.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                          {[arc.dateLabel, `${arc.locationIds.length} sites`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-border/65 pt-2.5">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 flex-1 gap-1.5 text-xs"
                onClick={() => {
                  hapticTap()
                  persistSnapshot()
                }}
              >
                <Link to="/bible/graph" search={graphSwitchSearch}>
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Graph</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 flex-1 gap-1.5 text-xs"
                onClick={() => {
                  hapticTap()
                  persistSnapshot()
                }}
              >
                <Link to="/bible/timeline" search={timelineSwitchSearch}>
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Timeline</span>
                </Link>
              </Button>
              {isFiltered && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 gap-1 px-2.5 text-xs text-primary"
                  onClick={handleResetView}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Desktop Collapsible Frosted Filter Panel */}
        {filtersOpen && (
          <div className="pointer-events-auto mt-2 hidden max-w-full flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-card/92 p-2 shadow-lg backdrop-blur-md sm:inline-flex">
            {renderFilterPickers()}
            {activeFilterCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  hapticTap()
                  setSelectedEra('all')
                  setScopeTestament(undefined)
                  setScopeBook(undefined)
                }}
              >
                Clear
              </Button>
            )}
          </div>
        )}

        {/* Desktop Collapsible Frosted Story Arcs Picker */}
        {storyArcsOpen && atlasIndex && atlasIndex.storyArcs.length > 0 && (
          <div className="pointer-events-auto mt-2 hidden max-w-md space-y-2 rounded-2xl border border-border/80 bg-card/94 p-2.5 shadow-xl backdrop-blur-md sm:block">
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Story Arcs
              </p>
              {activeEntityFocus?.isStoryArc && (
                <button
                  type="button"
                  onClick={() => {
                    focusEntity('event', null)
                    setStoryArcsOpen(false)
                  }}
                  className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="max-h-72 touch-pan-y space-y-1 overflow-y-auto overscroll-contain">
              {atlasIndex.storyArcs.map((arc) => {
                const isActive = focusedEventId === arc.id
                return (
                  <button
                    key={arc.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setStoryArcsOpen(false)
                      focusEntity('event', arc.id)
                    }}
                    className={cn(
                      'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors',
                      isActive
                        ? 'border-entity-event/45 bg-entity-event/12 text-foreground'
                        : 'border-transparent hover:bg-accent',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <BibleEntityIcon type="event" className="h-3.5 w-3.5" />
                      <span className="truncate font-medium text-foreground">{arc.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                      {[arc.dateLabel, `${arc.locationIds.length} sites`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Desktop Place-Type Key Pills + Active Focus Back Chip */}
        <div className="mt-2 flex flex-col items-start gap-1.5">
          <div className="hidden max-w-full sm:block">{renderCategoryPills()}</div>

          {activeEntityFocus && selectedPlace && (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                setSelectedPlaceId(null)
              }}
              className={cn(
                'pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors hover:opacity-90',
                getBibleEntityMeta(activeEntityFocus.kind).softBadgeClass,
              )}
            >
              <BibleEntityIcon type={activeEntityFocus.kind} className="h-3 w-3" />
              <span>Back to {activeEntityFocus.title}</span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop Floating Inspector */}
      {hasActiveInspector && (
        <div className="hidden lg:block">
          <div className="absolute right-4 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-20 max-h-[calc(100dvh-9.5rem)] w-84 touch-pan-y overflow-y-auto rounded-2xl border border-border/80 bg-card/92 p-4 shadow-xl backdrop-blur-md">
            <div className="space-y-3.5">
              {selectedPlace
                ? renderPlaceSummary(selectedPlace, true)
                : activeEntityFocus
                  ? renderEntityFocusSummary(activeEntityFocus, true)
                  : null}
              <div className="border-t border-border/70 pt-3">
                {selectedPlace
                  ? renderPlaceDetails(selectedPlace)
                  : activeEntityFocus
                    ? renderEntityFocusDetails(activeEntityFocus)
                    : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom-Left Status & Attribution Popover Pill */}
      {atlasIndex && (
        <div
          ref={attribContainerRef}
          onMouseEnter={() => setAttribOpen(true)}
          onMouseLeave={() => setAttribOpen(false)}
          className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-3 z-10 sm:left-4"
        >
          {attribOpen && (
            <div
              role="dialog"
              aria-label="Map data attribution"
              className="absolute bottom-[calc(100%+8px)] left-0 w-64 rounded-xl border border-border/80 bg-popover/96 p-3 text-[11px] leading-relaxed text-muted-foreground shadow-lg backdrop-blur-md"
            >
              <p className="mb-1.5 font-semibold text-foreground">Map &amp; Data Attribution</p>
              <p>
                Map tiles by{' '}
                <a
                  href="https://openfreemap.org"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                >
                  OpenFreeMap
                </a>{' '}
                · Map data{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                >
                  © OpenStreetMap contributors
                </a>{' '}
                · Elevation via AWS Terrain · Biblical sites via{' '}
                <a
                  href="https://github.com/robertrouse/theographic-bible-metadata"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                >
                  Theographic
                </a>
                .
              </p>
            </div>
          )}

          <button
            type="button"
            aria-label="Map attribution and data credits"
            aria-expanded={attribOpen}
            onClick={() => {
              hapticTap()
              setAttribOpen((prev) => !prev)
            }}
            className={cn(
              'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border/75 bg-card/85 text-muted-foreground shadow-sm backdrop-blur-md transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              attribOpen && 'border-primary/45 bg-card text-foreground',
            )}
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Bottom-Right Floating Map Controls */}
      <div className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] right-3 z-10 flex items-center gap-1 rounded-xl border border-border/80 bg-card/88 p-1 shadow-md backdrop-blur-md sm:right-4">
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
      </div>

      {/* Mobile & Tablet Multi-Snap Bottom Drawer (Peek → Half → Full Screen) */}
      <ExplorerBottomSheet
        open={hasActiveInspector}
        title={inspectorTitle}
        itemKey={inspectorKey}
        summary={
          selectedPlace
            ? renderPlaceSummary(selectedPlace, false)
            : activeEntityFocus
              ? renderEntityFocusSummary(activeEntityFocus, false)
              : null
        }
        details={
          selectedPlace
            ? renderPlaceDetails(selectedPlace)
            : activeEntityFocus
              ? renderEntityFocusDetails(activeEntityFocus)
              : null
        }
        onClose={closeActiveInspector}
      />
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Clock,
  Focus,
  GitBranch,
  Info,
  MapPin,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Route,
  Scan,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  BibleEntityIcon,
  BibleEntityShapeGlyph,
} from '@/features/bible/components/BibleEntityIcon'
import {
  BibleGraphCanvas,
  type BibleGraphCanvasHandle,
} from '@/features/bible/components/BibleGraphCanvas'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import {
  ExplorerBottomSheet,
  type SheetSnapPoint,
} from '@/features/bible/components/ExplorerBottomSheet'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import { TimelineEraPicker } from '@/features/bible/components/TimelineEraPicker'
import { getBibleBook, type Testament } from '@/features/bible/data/bibleBooks'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import { usePreventViewportZoom } from '@/features/bible/hooks/usePreventViewportZoom'
import { BIBLE_ENTITY_META } from '@/features/bible/lib/bibleEntityTheme'
import {
  BIBLE_GRAPH_MAP_QUERY_KEY,
  buildVisibleBibleGraph,
  extractStoryArcs,
  fetchBibleGraphMapDataset,
  findShortestConnectionPath,
  getFullNodeNeighborhood,
  type GraphLayoutMode,
  type GraphNodeType,
  type NodeNeighborSummary,
  type NodeTypeVisibility,
  type RawBibleGraphNode,
} from '@/features/bible/lib/bibleGraphMap'
import {
  clearLatestGraphMapSnapshot,
  type GraphViewport,
  parseGraphLayersParam,
  readGraphMapSnapshot,
  readLatestGraphMapSnapshot,
  serializeGraphLayersParam,
  writeGraphMapSnapshot,
} from '@/features/bible/lib/graphMapMemory'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

const ERA_LABEL_BY_ID = new Map(BIBLICAL_ERAS.map((era) => [era.id, era.label]))

const LAYOUT_OPTIONS: ReadonlyArray<SegmentedControlOption<GraphLayoutMode>> = [
  { value: 'web', label: 'Web', icon: Network },
  { value: 'timeline', label: 'Era', icon: Clock },
]

const STARTER_HUBS: ReadonlyArray<{ id: string; label: string; type: GraphNodeType }> = [
  { id: 'jesus_905', label: 'Jesus Christ', type: 'person' },
  { id: 'paul_2479', label: 'Paul', type: 'person' },
  { id: 'david_994', label: 'David', type: 'person' },
  { id: 'moses_2108', label: 'Moses', type: 'person' },
  { id: 'jerusalem_636', label: 'Jerusalem', type: 'location' },
  { id: 'apostles', label: 'Apostles', type: 'group' },
]

const DEFAULT_VISIBILITY: NodeTypeVisibility = {
  person: true,
  event: true,
  location: true,
  group: true,
}

function NeighborSection({
  title,
  items,
  visibility,
  onSelect,
}: {
  title: string
  items: readonly NodeNeighborSummary[]
  visibility: NodeTypeVisibility
  onSelect: (node: RawBibleGraphNode) => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (items.length === 0) return null

  const visibleItems = expanded ? items : items.slice(0, 10)
  const remaining = items.length - visibleItems.length

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title} ({items.length})
      </p>
      <div className="flex flex-wrap gap-1.5">
        {visibleItems.map((item) => {
          const isHiddenLayer = !visibility[item.node.type]
          return (
            <button
              key={`${item.kind}:${item.detailLabel ?? ''}:${item.node.id}`}
              type="button"
              onClick={() => onSelect(item.node)}
              className={cn(
                'inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isHiddenLayer
                  ? 'border-dashed border-border/80 bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground'
                  : 'border-border/80 bg-background/80 text-foreground hover:bg-accent',
              )}
              title={
                isHiddenLayer
                  ? `Click to reveal ${BIBLE_ENTITY_META[item.node.type].pluralLabel} and focus ${item.node.name}`
                  : item.node.name
              }
            >
              <BibleEntityIcon type={item.node.type} className="h-3 w-3" />
              <span className="max-w-[175px] truncate">{item.node.name}</span>
              {item.detailLabel && (
                <span className="text-[10px] text-muted-foreground">· {item.detailLabel}</span>
              )}
            </button>
          )
        })}
        {remaining > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex min-h-7 cursor-pointer items-center rounded-full border border-border/70 bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            +{remaining} more
          </button>
        )}
      </div>
    </div>
  )
}

export function BibleGraphMapPage() {
  const router = useRouter()
  const location = useLocation()
  const navigate = useNavigate()
  const search = useSearch({ from: '/bible/graph' })
  const bibleGraph = useBibleGraph()
  const canvasRef = useRef<BibleGraphCanvasHandle | null>(null)

  usePreventViewportZoom(bibleGraph.isActive)

  const historyKey =
    (location.state as { __TSR_key?: string } | undefined)?.__TSR_key ?? location.href

  // Resolve initial state once from URL search params + history/session snapshot
  const [initialContext] = useState(() => {
    const hasUrlParams = Boolean(
      search.era ||
        search.layout ||
        search.testament ||
        search.book ||
        search.focus ||
        search.pathTo ||
        search.layers ||
        search.isolate,
    )
    const historySnapshot = readGraphMapSnapshot(historyKey)
    const fallbackSnapshot = !hasUrlParams ? readLatestGraphMapSnapshot() : null
    const snapshot = historySnapshot ?? fallbackSnapshot

    const visibility = parseGraphLayersParam(search.layers) ??
      snapshot?.visibility ?? { ...DEFAULT_VISIBILITY }
    const layoutMode: GraphLayoutMode = search.layout ?? snapshot?.layoutMode ?? 'web'
    const selectedEra: BiblicalEraId = search.era ?? snapshot?.selectedEra ?? 'all'
    const book = search.book ?? (hasUrlParams ? undefined : snapshot?.book)
    const testament = book
      ? undefined
      : (search.testament ?? (hasUrlParams ? undefined : snapshot?.testament))
    const selectedNodeId: string | null = search.focus ?? snapshot?.selectedNodeId ?? null
    const pathTargetId: string | null =
      search.pathTo ?? (hasUrlParams ? null : (snapshot?.pathTargetId ?? null))
    const isolateNeighborhood =
      search.isolate ?? (hasUrlParams ? false : (snapshot?.isolateNeighborhood ?? false))
    const isolateDepth: 1 | 2 =
      search.depth ?? (hasUrlParams ? 1 : (snapshot?.isolateDepth ?? 1))
    const viewport: GraphViewport | null = snapshot?.viewport ?? null

    return {
      visibility,
      layoutMode,
      selectedEra,
      testament,
      book,
      selectedNodeId,
      pathTargetId,
      isolateNeighborhood,
      isolateDepth,
      viewport,
      shouldAutoFocusSelected: Boolean(selectedNodeId && !pathTargetId && !viewport),
    }
  })

  const [visibility, setVisibility] = useState<NodeTypeVisibility>(initialContext.visibility)
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>(initialContext.layoutMode)
  const [selectedEra, setSelectedEra] = useState<BiblicalEraId>(initialContext.selectedEra)
  const [scopeTestament, setScopeTestament] = useState<Testament | undefined>(
    initialContext.testament,
  )
  const [scopeBook, setScopeBook] = useState<string | undefined>(initialContext.book)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialContext.selectedNodeId)
  const [pathTargetId, setPathTargetId] = useState<string | null>(initialContext.pathTargetId)
  const [pathPickerOpen, setPathPickerOpen] = useState(false)
  const [pathSearchQuery, setPathSearchQuery] = useState('')
  const [isolateNeighborhood, setIsolateNeighborhood] = useState(initialContext.isolateNeighborhood)
  const [isolateDepth, setIsolateDepth] = useState<1 | 2>(initialContext.isolateDepth)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [exploreOpen, setExploreOpen] = useState(false)
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [requestedSheetSnap, setRequestedSheetSnap] = useState<SheetSnapPoint | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const keyContainerRef = useRef<HTMLDivElement | null>(null)

  const pendingFocusIdRef = useRef<string | null>(
    initialContext.shouldAutoFocusSelected ? initialContext.selectedNodeId : null,
  )
  const pendingFitPathRef = useRef<boolean>(Boolean(initialContext.pathTargetId && !initialContext.viewport))
  const latestViewportRef = useRef<GraphViewport | null>(initialContext.viewport)
  const latestStateRef = useRef({
    historyKey,
    visibility,
    layoutMode,
    selectedEra,
    testament: scopeTestament,
    book: scopeBook,
    selectedNodeId,
    pathTargetId,
    isolateNeighborhood,
    isolateDepth,
  })

  const scopedBookObj = useMemo(() => (scopeBook ? getBibleBook(scopeBook) : undefined), [scopeBook])

  const persistSnapshot = useCallback(
    (viewportOverride?: GraphViewport | null) => {
      const vp =
        viewportOverride !== undefined
          ? viewportOverride
          : (canvasRef.current?.getViewport() ?? latestViewportRef.current)
      if (vp) latestViewportRef.current = vp
      writeGraphMapSnapshot(historyKey, {
        visibility,
        layoutMode,
        selectedEra,
        testament: scopeTestament,
        book: scopeBook,
        selectedNodeId,
        pathTargetId,
        isolateNeighborhood,
        isolateDepth,
        viewport: vp ?? null,
      })
    },
    [
      historyKey,
      visibility,
      layoutMode,
      selectedEra,
      scopeTestament,
      scopeBook,
      selectedNodeId,
      pathTargetId,
      isolateNeighborhood,
      isolateDepth,
    ],
  )

  // Keep latest ref fresh and sync state + URL search params whenever filters/selection change
  useEffect(() => {
    latestStateRef.current = {
      historyKey,
      visibility,
      layoutMode,
      selectedEra,
      testament: scopeTestament,
      book: scopeBook,
      selectedNodeId,
      pathTargetId,
      isolateNeighborhood,
      isolateDepth,
    }
    persistSnapshot()

    const nextEra = selectedEra === 'all' ? undefined : selectedEra
    const nextLayout = layoutMode === 'web' ? undefined : layoutMode
    const nextBook = scopeBook
    const nextTestament = scopeBook ? undefined : scopeTestament
    const nextFocus = selectedNodeId ?? undefined
    const nextPathTo = nextFocus && pathTargetId ? pathTargetId : undefined
    const nextLayers = serializeGraphLayersParam(visibility)
    const nextIsolate = isolateNeighborhood && nextFocus ? true : undefined
    const nextDepth = nextIsolate && isolateDepth === 2 ? 2 : undefined

    if (
      search.era !== nextEra ||
      search.layout !== nextLayout ||
      search.testament !== nextTestament ||
      search.book !== nextBook ||
      search.focus !== nextFocus ||
      search.pathTo !== nextPathTo ||
      search.layers !== nextLayers ||
      search.isolate !== nextIsolate ||
      search.depth !== nextDepth
    ) {
      void navigate({
        to: '/bible/graph',
        search: {
          era: nextEra,
          layout: nextLayout,
          testament: nextTestament,
          book: nextBook,
          focus: nextFocus,
          pathTo: nextPathTo,
          layers: nextLayers,
          isolate: nextIsolate,
          depth: nextDepth,
        },
        replace: true,
      })
    }
  }, [
    historyKey,
    visibility,
    layoutMode,
    selectedEra,
    scopeTestament,
    scopeBook,
    selectedNodeId,
    pathTargetId,
    isolateNeighborhood,
    isolateDepth,
    search.era,
    search.layout,
    search.testament,
    search.book,
    search.focus,
    search.pathTo,
    search.layers,
    search.isolate,
    search.depth,
    navigate,
    persistSnapshot,
  ])

  // Lock background scroll while full-bleed graph is active & support Escape to dismiss popovers/selection
  useEffect(() => {
    if (!bibleGraph.isActive) return
    const unlock = lockBodyScroll()
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      if (filtersOpen || exploreOpen || mobileControlsOpen || keyOpen) {
        e.preventDefault()
        setFiltersOpen(false)
        setExploreOpen(false)
        setMobileControlsOpen(false)
        setKeyOpen(false)
      } else if (pathPickerOpen) {
        e.preventDefault()
        setPathPickerOpen(false)
      } else if (selectedNodeId) {
        e.preventDefault()
        setSelectedNodeId(null)
        setPathTargetId(null)
        setIsolateNeighborhood(false)
        setRequestedSheetSnap(null)
      }
    }
    const handlePointerDown = (e: PointerEvent) => {
      if (!keyOpen) return
      if (e.target instanceof Node && !keyContainerRef.current?.contains(e.target)) {
        setKeyOpen(false)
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
    exploreOpen,
    mobileControlsOpen,
    keyOpen,
    pathPickerOpen,
    selectedNodeId,
  ])

  // Flush final camera viewport on unmount so navigating away saves exact spot
  useEffect(() => {
    return () => {
      const snap = latestStateRef.current
      writeGraphMapSnapshot(snap.historyKey, {
        visibility: snap.visibility,
        layoutMode: snap.layoutMode,
        selectedEra: snap.selectedEra,
        testament: snap.testament,
        book: snap.book,
        selectedNodeId: snap.selectedNodeId,
        pathTargetId: snap.pathTargetId,
        isolateNeighborhood: snap.isolateNeighborhood,
        isolateDepth: snap.isolateDepth,
        viewport: latestViewportRef.current,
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

  const storyArcs = useMemo(() => (dataset ? extractStoryArcs(dataset) : []), [dataset])

  const selectedRawNode = useMemo(() => {
    if (!dataset || !selectedNodeId) return null
    return dataset.nodes.find((n) => n.id === selectedNodeId) ?? null
  }, [dataset, selectedNodeId])

  const pathTargetRawNode = useMemo(() => {
    if (!dataset || !pathTargetId) return null
    return dataset.nodes.find((n) => n.id === pathTargetId) ?? null
  }, [dataset, pathTargetId])

  const connectionPath = useMemo(() => {
    if (!dataset || !selectedNodeId || !pathTargetId) return null
    return findShortestConnectionPath(dataset, selectedNodeId, pathTargetId)
  }, [dataset, selectedNodeId, pathTargetId])

  const effectiveIsolateNodeId =
    isolateNeighborhood && selectedRawNode && visibility[selectedRawNode.type]
      ? selectedRawNode.id
      : null

  const projectedGraph = useMemo(() => {
    if (!dataset) return null
    return buildVisibleBibleGraph(dataset, {
      visibility,
      selectedEra,
      scope: scopeBook || scopeTestament ? { book: scopeBook, testament: scopeTestament } : undefined,
      isolateNodeId: effectiveIsolateNodeId,
      isolateDepth,
      forceIncludeNodeIds: connectionPath?.nodeIdSet ?? null,
    })
  }, [
    dataset,
    visibility,
    selectedEra,
    scopeBook,
    scopeTestament,
    effectiveIsolateNodeId,
    isolateDepth,
    connectionPath,
  ])

  const selectedNeighborhood = useMemo(() => {
    if (!dataset || !selectedNodeId) return null
    return getFullNodeNeighborhood(dataset, selectedNodeId)
  }, [dataset, selectedNodeId])

  // Fly camera to pending focused node or traced connection path once graph settles
  useEffect(() => {
    if (!projectedGraph) return
    if (pendingFitPathRef.current && connectionPath && connectionPath.nodeIds.length > 0) {
      const timer = window.setTimeout(() => {
        canvasRef.current?.fitNodes(connectionPath.nodeIds)
        pendingFitPathRef.current = false
      }, 360)
      return () => window.clearTimeout(timer)
    }

    const targetId = pendingFocusIdRef.current
    if (!targetId || !projectedGraph.nodeById.has(targetId)) return
    const timer = window.setTimeout(() => {
      canvasRef.current?.focusNode(targetId)
      pendingFocusIdRef.current = null
    }, 340)
    return () => window.clearTimeout(timer)
  }, [projectedGraph, connectionPath])

  const rankNodes = useCallback(
    (rawQuery: string, excludeId?: string | null) => {
      if (!dataset) return []
      const q = rawQuery.trim().toLowerCase()
      if (q.length < 2) return []

      const scored: Array<{ score: number; node: RawBibleGraphNode }> = []
      for (const node of dataset.nodes) {
        if (excludeId && node.id === excludeId) continue
        const lower = node.name.toLowerCase()
        let score = 0
        if (lower === q) score = 1000
        else if (lower.startsWith(q)) score = 600
        else if (lower.includes(` ${q}`)) score = 380
        else if (lower.includes(q)) score = 180
        if (score === 0) continue

        if (visibility[node.type]) score += 40
        score += Math.min(200, node.refs)
        scored.push({ score, node })
      }
      scored.sort((a, b) => b.score - a.score)
      return scored.slice(0, 8).map((s) => s.node)
    },
    [dataset, visibility],
  )

  const searchMatches = useMemo(() => rankNodes(searchQuery), [rankNodes, searchQuery])
  const pathSearchMatches = useMemo(
    () => rankNodes(pathSearchQuery, selectedNodeId),
    [rankNodes, pathSearchQuery, selectedNodeId],
  )

  const handleBack = () => {
    if (window.history.length > 1) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/timeline' })
    }
  }

  const toggleNodeType = (type: GraphNodeType) => {
    hapticTap()
    setVisibility((prev) => {
      const next = { ...prev, [type]: !prev[type] }
      if (!next.person && !next.event && !next.location && !next.group) {
        return prev
      }
      if (!next[type] && selectedRawNode?.type === type) {
        setIsolateNeighborhood(false)
      }
      return next
    })
  }

  const jumpToNode = (node: RawBibleGraphNode, options?: { keepPath?: boolean }) => {
    hapticTap()
    setSearchQuery('')
    setSearchFocused(false)
    setPathPickerOpen(false)
    if (!options?.keepPath) {
      setPathTargetId(null)
    }
    if (!visibility[node.type]) {
      setVisibility((prev) => ({ ...prev, [node.type]: true }))
    }
    if (projectedGraph && !projectedGraph.nodeById.has(node.id)) {
      if (selectedEra !== 'all') setSelectedEra('all')
      if (scopeBook || scopeTestament) {
        setScopeBook(undefined)
        setScopeTestament(undefined)
      }
    }
    setSelectedNodeId(node.id)
    pendingFocusIdRef.current = node.id
    if (projectedGraph?.nodeById.has(node.id)) {
      canvasRef.current?.focusNode(node.id)
    }
  }

  const tracePathTo = (targetNode: RawBibleGraphNode) => {
    hapticTap()
    setPathPickerOpen(false)
    setPathSearchQuery('')
    setIsolateNeighborhood(false)
    setPathTargetId(targetNode.id)
    pendingFitPathRef.current = true
  }

  const focusStoryArc = (arcId: string) => {
    hapticTap()
    setExploreOpen(false)
    setFiltersOpen(false)
    setMobileControlsOpen(false)
    setPathTargetId(null)
    setPathPickerOpen(false)
    setVisibility((prev) => (prev.event ? prev : { ...prev, event: true }))
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setSelectedNodeId(arcId)
    setIsolateDepth(1)
    setIsolateNeighborhood(true)
    pendingFocusIdRef.current = null
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 320)
  }

  const handleResetView = () => {
    hapticTap()
    latestViewportRef.current = null
    clearLatestGraphMapSnapshot(historyKey)
    setVisibility({ ...DEFAULT_VISIBILITY })
    setLayoutMode('web')
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setSelectedNodeId(null)
    setPathTargetId(null)
    setPathPickerOpen(false)
    setIsolateNeighborhood(false)
    setIsolateDepth(1)
    setFiltersOpen(false)
    setExploreOpen(false)
    setMobileControlsOpen(false)
    setKeyOpen(false)
    setSearchQuery('')
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 260)
  }

  if (bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Bible Graph" onBack={handleBack} backLabel="Back" />
        <div className="h-[60dvh] min-h-[380px] animate-pulse rounded-2xl border border-border/70 bg-card/60" />
      </div>
    )
  }

  if (!bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Bible Graph"
          subtitle="Interactive network of Scripture"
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

  const visibleSelectedNode =
    selectedNodeId && projectedGraph ? (projectedGraph.nodeById.get(selectedNodeId) ?? null) : null
  const activeInspectorNode = selectedRawNode

  const renderNodeSummary = (node: RawBibleGraphNode, showCloseButton: boolean) => {
    const meta = BIBLE_ENTITY_META[node.type]
    const eraLabel = ERA_LABEL_BY_ID.get(node.era)
    const isVisibleInCanvas = Boolean(visibleSelectedNode)
    const entryHref =
      node.type === 'event'
        ? { to: '/bible/timeline' as const, search: { era: node.era, event: node.id } }
        : {
            to: '/bible/graph/$type/$id' as const,
            params: {
              type:
                node.type === 'person'
                  ? 'people'
                  : node.type === 'location'
                    ? 'places'
                    : 'groups',
              id: node.id,
            },
          }

    return (
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className={cn('gap-1 px-2 py-0.5 text-[11px] font-medium', meta.activePillClass)}
              >
                <BibleEntityIcon type={node.type} className="h-3 w-3" />
                <span>{meta.label}</span>
              </Badge>
              {node.refs > 0 && (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {node.refs}{' '}
                  {node.type === 'group'
                    ? node.refs === 1
                      ? 'member'
                      : 'members'
                    : node.refs === 1
                      ? 'verse'
                      : 'verses'}
                </span>
              )}
            </div>
            <h2 className="font-serif text-lg font-semibold leading-snug text-foreground">
              {node.name}
            </h2>
            {(node.sub || eraLabel) && (
              <p className="text-xs text-muted-foreground">
                {[node.sub, eraLabel].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {showCloseButton && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label="Close inspector"
              onClick={() => {
                hapticTap()
                setSelectedNodeId(null)
                setPathTargetId(null)
                setPathPickerOpen(false)
                setIsolateNeighborhood(false)
                setRequestedSheetSnap(null)
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isVisibleInCanvas && (
            <Button
              type="button"
              variant={isolateNeighborhood ? 'default' : 'outline'}
              size="sm"
              className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
              onClick={() => {
                hapticTap()
                setIsolateNeighborhood((prev) => !prev)
              }}
            >
              <Focus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isolateNeighborhood ? 'Full map' : 'Isolate'}</span>
            </Button>
          )}
          {isolateNeighborhood && isVisibleInCanvas && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-2 text-xs tabular-nums sm:h-8"
              title="Toggle 1-hop or 2-hop neighborhood"
              onClick={() => {
                hapticTap()
                setIsolateDepth((d) => (d === 1 ? 2 : 1))
              }}
            >
              {isolateDepth}-hop
            </Button>
          )}
          <Button
            type="button"
            variant={pathPickerOpen || pathTargetId ? 'default' : 'outline'}
            size="sm"
            className="h-9 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
            onClick={() => {
              hapticTap()
              setPathPickerOpen((prev) => {
                const next = !prev
                if (next) setRequestedSheetSnap('half')
                return next
              })
            }}
          >
            <Route className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Path</span>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 gap-1 px-2.5 text-xs sm:h-8"
            onClick={() => {
              hapticTap()
              persistSnapshot()
            }}
          >
            {entryHref.to === '/bible/timeline' ? (
              <Link to={entryHref.to} search={entryHref.search}>
                <span>Timeline</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link to={entryHref.to} params={entryHref.params}>
                <span>Entry</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </Button>
        </div>
      </div>
    )
  }

  const renderNodeDetails = (node: RawBibleGraphNode) => {
    const prevEvent = selectedNeighborhood?.previousEvents[0]?.node ?? null
    const nextEvent = selectedNeighborhood?.nextEvents[0]?.node ?? null

    return (
      <div className="space-y-3.5">
        {typeof node.lat === 'number' && typeof node.lng === 'number' && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {Math.abs(node.lat).toFixed(2)}° {node.lat >= 0 ? 'N' : 'S'},{' '}
              {Math.abs(node.lng).toFixed(2)}° {node.lng >= 0 ? 'E' : 'W'}
            </span>
            <Link
              to="/bible/map"
              search={{ place: node.id }}
              onClick={() => {
                hapticTap()
                persistSnapshot()
              }}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span>View on Map</span>
            </Link>
          </div>
        )}

        {/* Inline Path Target Picker */}
        {pathPickerOpen && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                Trace shortest path from {node.name}
              </p>
              <button
                type="button"
                onClick={() => {
                  setPathPickerOpen(false)
                  setPathSearchQuery('')
                }}
                className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
            <SearchInput
              value={pathSearchQuery}
              onValueChange={setPathSearchQuery}
              placeholder="Pick destination (e.g. Paul, Rome, David)…"
              aria-label="Destination entity for path tracing"
            />
            {pathSearchMatches.length > 0 ? (
              <div className="max-h-44 touch-pan-y space-y-0.5 overflow-y-auto overscroll-contain">
                {pathSearchMatches.map((cand) => {
                  const candMeta = BIBLE_ENTITY_META[cand.type]
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => tracePathTo(cand)}
                      className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-accent"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <BibleEntityIcon type={cand.type} className="h-3.5 w-3.5" />
                        <span className="truncate font-medium text-foreground">{cand.name}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {candMeta.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              pathSearchQuery.trim().length < 2 &&
              dataset && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {STARTER_HUBS.filter((h) => h.id !== node.id)
                    .slice(0, 4)
                    .map((hub) => {
                      const raw = dataset.nodes.find((n) => n.id === hub.id)
                      if (!raw) return null
                      return (
                        <button
                          key={hub.id}
                          type="button"
                          onClick={() => tracePathTo(raw)}
                          className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-[11px] font-medium text-foreground hover:bg-accent"
                        >
                          <BibleEntityIcon type={hub.type} className="h-3 w-3" />
                          <span>{hub.label}</span>
                        </button>
                      )
                    })}
                </div>
              )
            )}
          </div>
        )}

        {/* Active Traced Connection Path */}
        {pathTargetRawNode && (
          <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/8 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {connectionPath
                    ? `${connectionPath.steps.length} ${connectionPath.steps.length === 1 ? 'hop' : 'hops'} to ${pathTargetRawNode.name}`
                    : `No path found to ${pathTargetRawNode.name}`}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {connectionPath && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap()
                      canvasRef.current?.fitNodes(connectionPath.nodeIds)
                    }}
                    className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/15"
                  >
                    Frame
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setPathTargetId(null)
                  }}
                  className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
            </div>

            {connectionPath && (
              <ol className="space-y-1">
                {connectionPath.steps.map((step, idx) => (
                  <li key={`${step.fromNode.id}->${step.toNode.id}`} className="space-y-1">
                    {idx === 0 && (
                      <button
                        type="button"
                        onClick={() => canvasRef.current?.focusNode(step.fromNode.id)}
                        className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg bg-background/80 px-2 py-1 text-left text-xs font-medium text-foreground hover:bg-accent"
                      >
                        <BibleEntityIcon type={step.fromNode.type} className="h-3.5 w-3.5" />
                        <span className="truncate">{step.fromNode.name}</span>
                      </button>
                    )}
                    <div className="flex items-center gap-1.5 pl-2.5 text-[11px] text-muted-foreground">
                      <ArrowDown className="h-3 w-3 shrink-0 text-primary/70" aria-hidden="true" />
                      <span>{step.phrase}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => canvasRef.current?.focusNode(step.toNode.id)}
                      className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg bg-background/80 px-2 py-1 text-left text-xs font-medium text-foreground hover:bg-accent"
                    >
                      <BibleEntityIcon type={step.toNode.type} className="h-3.5 w-3.5" />
                      <span className="truncate">{step.toNode.name}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* Narrative Stepper for Events (Previous / Next curated story link) */}
        {(prevEvent || nextEvent) && (
          <div className="grid grid-cols-2 gap-1.5">
            {prevEvent ? (
              <button
                type="button"
                onClick={() => jumpToNode(prevEvent)}
                className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-entity-event" />
                <span className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
                    Previous
                  </span>
                  <span className="block truncate font-medium text-foreground">
                    {prevEvent.name}
                  </span>
                </span>
              </button>
            ) : (
              <div />
            )}
            {nextEvent && (
              <button
                type="button"
                onClick={() => jumpToNode(nextEvent)}
                className="flex min-h-9 cursor-pointer items-center justify-end gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2.5 py-1.5 text-right text-xs transition-colors hover:bg-accent"
              >
                <span className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
                    Next
                  </span>
                  <span className="block truncate font-medium text-foreground">
                    {nextEvent.name}
                  </span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-entity-event" />
              </button>
            )}
          </div>
        )}

        {/* Categorized Connections */}
        {selectedNeighborhood && (
          <div className="space-y-3">
            <NeighborSection
              title="Story Arc"
              items={selectedNeighborhood.storyArcParents}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Events in Arc"
              items={selectedNeighborhood.storyArcChildren}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Family"
              items={selectedNeighborhood.family}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Birth & Death"
              items={selectedNeighborhood.biographical}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Region & Sites"
              items={selectedNeighborhood.placeHierarchy}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Groups"
              items={selectedNeighborhood.groups}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title={node.type === 'group' ? 'Members' : 'People'}
              items={selectedNeighborhood.people}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Events"
              items={selectedNeighborhood.events}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Locations"
              items={selectedNeighborhood.locations}
              visibility={visibility}
              onSelect={jumpToNode}
            />
          </div>
        )}

        {/* Books Mentioned — click to filter graph to that Bible book */}
        {node.books && node.books.length > 0 && (
          <div className="space-y-1.5 border-t border-border/70 pt-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              <span>Books ({node.books.length})</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {node.books.slice(0, 10).map((code) => {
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
                    title={
                      isActiveBook
                        ? `Clear ${bookObj?.name ?? code} filter`
                        : `Filter graph to ${bookObj?.name ?? code}`
                    }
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
              {node.books.length > 10 && (
                <span className="inline-flex min-h-7 items-center px-1.5 text-[11px] text-muted-foreground">
                  +{node.books.length - 10} more
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  const isFiltered =
    !visibility.person ||
    !visibility.event ||
    !visibility.location ||
    !visibility.group ||
    layoutMode !== 'web' ||
    selectedEra !== 'all' ||
    Boolean(scopeBook || scopeTestament) ||
    Boolean(pathTargetId) ||
    isolateNeighborhood

  const activeFilterCount =
    (selectedEra !== 'all' ? 1 : 0) + (scopeBook || scopeTestament ? 1 : 0)
  const hiddenLayerCount = (['person', 'event', 'location', 'group'] as const).filter(
    (t) => !visibility[t],
  ).length
  const mobileActiveControlCount = activeFilterCount + hiddenLayerCount

  const renderNodeTypeToggles = () => (
    <div
      role="group"
      aria-label="Toggle node types"
      className="pointer-events-auto flex touch-pan-x items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {(['person', 'event', 'location', 'group'] as const).map((type) => {
        const meta = BIBLE_ENTITY_META[type]
        const active = visibility[type]
        const count = projectedGraph?.countsByType[type] ?? 0
        return (
          <button
            key={type}
            type="button"
            aria-pressed={active}
            onClick={() => toggleNodeType(type)}
            className={cn(
              'inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium shadow-xs backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? cn('bg-card/92', meta.activePillClass)
                : 'border-border/75 bg-card/75 text-muted-foreground opacity-75 hover:bg-card/90 hover:opacity-100',
            )}
          >
            <BibleEntityIcon
              type={type}
              colored={active}
              className={cn('h-3.5 w-3.5', !active && 'text-muted-foreground')}
            />
            <span>{meta.pluralLabel}</span>
            {projectedGraph && (
              <span className="tabular-nums text-[11px] text-muted-foreground">
                {active ? count : 'Off'}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )

  const renderFilterPickers = () => (
    <div className="flex flex-wrap items-center gap-2">
      <TimelineEraPicker
        selectedEra={selectedEra}
        onSelectEra={(era) => {
          setSelectedEra(era)
          setIsolateNeighborhood(false)
        }}
      />

      <SearchScopePicker
        testament={scopeTestament}
        scopedBook={scopedBookObj}
        dialogTitle="Filter Graph by Book"
        dialogDescription="Focus the Bible Graph on a testament or a single book of Scripture."
        onSelectScope={({ testament, book }) => {
          setScopeTestament(testament)
          setScopeBook(book)
          setIsolateNeighborhood(false)
        }}
      />
    </div>
  )

  const mapSwitchSearch = activeInspectorNode
    ? activeInspectorNode.type === 'location'
      ? { place: activeInspectorNode.id }
      : activeInspectorNode.type === 'person'
        ? { person: activeInspectorNode.id }
        : activeInspectorNode.type === 'event'
          ? { event: activeInspectorNode.id }
          : {
              ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
              ...(scopeBook ? { book: scopeBook } : {}),
              ...(!scopeBook && scopeTestament ? { testament: scopeTestament } : {}),
            }
    : {
        ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
        ...(scopeBook ? { book: scopeBook } : {}),
        ...(!scopeBook && scopeTestament ? { testament: scopeTestament } : {}),
      }

  const timelineSwitchSearch = activeInspectorNode
    ? activeInspectorNode.type === 'event'
      ? { era: activeInspectorNode.era, event: activeInspectorNode.id }
      : selectedNeighborhood && selectedNeighborhood.events.length > 0
        ? {
            era: selectedNeighborhood.events[0]!.node.era,
            event: selectedNeighborhood.events[0]!.node.id,
          }
        : {
            ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
          }
    : {
        ...(selectedEra !== 'all' ? { era: selectedEra } : {}),
      }

  return (
    <div className="fixed inset-0 z-[45] touch-none overflow-hidden bg-background">
      {/* Full-bleed Interactive Graph Canvas */}
      {datasetQuery.isPending ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
          <GitBranch className="h-6 w-6 animate-pulse text-primary/70" aria-hidden="true" />
          <span>Building interactive Scripture graph…</span>
        </div>
      ) : datasetQuery.isError || !projectedGraph ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-sm text-muted-foreground">Could not load the Bible Graph dataset.</p>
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
        <BibleGraphCanvas
          ref={canvasRef}
          graph={projectedGraph}
          layoutMode={layoutMode}
          selectedNodeId={selectedNodeId}
          highlightedPath={connectionPath}
          initialViewport={initialContext.viewport}
          onViewportChange={(vp) => {
            latestViewportRef.current = vp
            persistSnapshot(vp)
          }}
          onSelectNode={(id) => {
            if (id) hapticTap()
            setSelectedNodeId(id)
            setPathPickerOpen(false)
            setExploreOpen(false)
            setMobileControlsOpen(false)
            if (!id) {
              setIsolateNeighborhood(false)
              setPathTargetId(null)
            }
          }}
          className="h-full w-full"
        />
      )}

      {/* Minimal Floating Top Overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-xl">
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
                aria-label="Jump to node in Bible Graph"
                className="h-10 rounded-full border-border/80 bg-card/88 shadow-md backdrop-blur-md"
              />
              {searchFocused && searchMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-border/85 bg-popover/96 p-1.5 shadow-xl backdrop-blur-md">
                  {searchMatches.map((node) => {
                    const meta = BIBLE_ENTITY_META[node.type]
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => jumpToNode(node)}
                        className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <BibleEntityIcon type={node.type} className="h-3.5 w-3.5" />
                          <span className="truncate font-medium text-foreground">{node.name}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {meta.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Mobile Consolidated Controls Trigger */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={mobileControlsOpen}
              aria-label="Open graph controls, layers, filters, and story arcs"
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
                setExploreOpen(false)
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

            {dataset && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={exploreOpen}
                aria-label="Explore presets, story arcs, and key figures"
                title="Explore"
                onClick={() => {
                  hapticTap()
                  setFiltersOpen(false)
                  setExploreOpen((prev) => !prev)
                }}
                className={cn(
                  'hidden h-10 shrink-0 gap-1.5 rounded-full border border-border/80 bg-card/88 px-3 text-xs shadow-md backdrop-blur-md hover:bg-card sm:inline-flex',
                  exploreOpen && 'border-primary/50 text-primary',
                )}
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span className="hidden md:inline">Explore</span>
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
              <Link to="/bible/map" search={mapSwitchSearch} aria-label="Switch to Bible Map">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Map</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Mobile Consolidated Controls Panel */}
        {mobileControlsOpen && (
          <div className="pointer-events-auto mt-2 max-h-[calc(100dvh-6rem)] touch-pan-y space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-border/80 bg-card/95 p-3 shadow-xl backdrop-blur-md sm:hidden">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Layout
              </p>
              <SegmentedControl
                layout="inline"
                size="sm"
                ariaLabel="Graph layout mode"
                options={LAYOUT_OPTIONS}
                value={layoutMode}
                onChange={setLayoutMode}
              />
            </div>

            <div className="space-y-1.5 border-t border-border/65 pt-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Node Types
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(['person', 'event', 'location', 'group'] as const).map((type) => {
                  const meta = BIBLE_ENTITY_META[type]
                  const active = visibility[type]
                  const count = projectedGraph?.countsByType[type] ?? 0
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleNodeType(type)}
                      className={cn(
                        'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? meta.activePillClass
                          : 'border-border/80 bg-background/60 text-muted-foreground opacity-75',
                      )}
                    >
                      <BibleEntityIcon
                        type={type}
                        colored={active}
                        className={cn('h-3.5 w-3.5', !active && 'text-muted-foreground')}
                      />
                      <span>{meta.pluralLabel}</span>
                      {projectedGraph && (
                        <span className="tabular-nums text-[11px] text-muted-foreground">
                          {active ? count : 'Off'}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/65 pt-2.5">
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

            {storyArcs.length > 0 && (
              <div className="space-y-1.5 border-t border-border/65 pt-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Story Arcs
                </p>
                <div className="max-h-40 space-y-1 overflow-y-auto overscroll-contain">
                  {storyArcs.map((arc) => {
                    const isActive = selectedNodeId === arc.id
                    return (
                      <button
                        key={arc.id}
                        type="button"
                        onClick={() => focusStoryArc(arc.id)}
                        className={cn(
                          'flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors',
                          isActive
                            ? 'border-entity-event/45 bg-entity-event/12 text-foreground'
                            : 'border-transparent hover:bg-accent',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <BibleEntityIcon type="event" className="h-3.5 w-3.5" />
                          <span className="truncate font-medium text-foreground">{arc.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                          {[arc.dateLabel, `${arc.events.length} events`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {dataset && (
              <div className="space-y-1.5 border-t border-border/65 pt-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Jump To
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {STARTER_HUBS.map((hub) => {
                    const raw = dataset.nodes.find((n) => n.id === hub.id)
                    if (!raw) return null
                    return (
                      <button
                        key={hub.id}
                        type="button"
                        onClick={() => {
                          setMobileControlsOpen(false)
                          jumpToNode(raw)
                        }}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/75 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                      >
                        <BibleEntityIcon type={hub.type} className="h-3.5 w-3.5" />
                        <span>{hub.label}</span>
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
                <Link to="/bible/map" search={mapSwitchSearch}>
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Map</span>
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

        {/* Desktop Collapsible Frosted Settings & Filter Panel */}
        {filtersOpen && (
          <div className="pointer-events-auto mt-2 hidden max-w-full flex-wrap items-center gap-2 rounded-2xl border border-border/80 bg-card/92 p-2 shadow-lg backdrop-blur-md sm:inline-flex">
            <SegmentedControl
              layout="inline"
              size="sm"
              ariaLabel="Graph layout mode"
              options={LAYOUT_OPTIONS}
              value={layoutMode}
              onChange={setLayoutMode}
            />
            <span className="h-5 w-px bg-border/80" aria-hidden="true" />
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

        {/* Desktop Collapsible Frosted Story Arcs & Quick-Jump Hubs */}
        {exploreOpen && dataset && (
          <div className="pointer-events-auto mt-2 hidden max-w-lg space-y-2.5 rounded-2xl border border-border/80 bg-card/94 p-3 shadow-xl backdrop-blur-md sm:block">
            {storyArcs.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Story Arcs
                </p>
                <div className="max-h-48 touch-pan-y space-y-1 overflow-y-auto overscroll-contain pr-0.5">
                  {storyArcs.map((arc) => {
                    const isActive = selectedNodeId === arc.id
                    return (
                      <button
                        key={arc.id}
                        type="button"
                        onClick={() => focusStoryArc(arc.id)}
                        className={cn(
                          'flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-1 text-left text-xs transition-colors',
                          isActive
                            ? 'border-entity-event/45 bg-entity-event/12 text-foreground'
                            : 'border-transparent hover:bg-accent',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <BibleEntityIcon type="event" className="h-3.5 w-3.5" />
                          <span className="truncate font-medium text-foreground">{arc.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                          {[arc.dateLabel, `${arc.events.length} events`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div
              className={cn(
                'space-y-1.5',
                storyArcs.length > 0 && 'border-t border-border/65 pt-2.5',
              )}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Jump To
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_HUBS.map((hub) => {
                  const raw = dataset.nodes.find((n) => n.id === hub.id)
                  if (!raw) return null
                  return (
                    <button
                      key={hub.id}
                      type="button"
                      onClick={() => {
                        setExploreOpen(false)
                        jumpToNode(raw)
                      }}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/75 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                    >
                      <BibleEntityIcon type={hub.type} className="h-3.5 w-3.5" />
                      <span>{hub.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Desktop Floating Node-Type Toggle Pills + Active Mode Chips */}
        <div className="mt-2 flex flex-col items-start gap-1.5">
          <div className="hidden max-w-full sm:block">{renderNodeTypeToggles()}</div>

          {isolateNeighborhood && activeInspectorNode && (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                setIsolateNeighborhood(false)
              }}
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/40 bg-card/90 px-3 py-1 text-[11px] font-medium text-primary shadow-sm backdrop-blur-md transition-colors hover:bg-card"
            >
              <Focus className="h-3 w-3" aria-hidden="true" />
              <span>
                {isolateDepth}-hop around {activeInspectorNode.name}
              </span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}

          {connectionPath && activeInspectorNode && pathTargetRawNode && (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                setPathTargetId(null)
              }}
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/45 bg-card/90 px-3 py-1 text-[11px] font-medium text-primary shadow-sm backdrop-blur-md transition-colors hover:bg-card"
            >
              <Route className="h-3 w-3" aria-hidden="true" />
              <span>
                {activeInspectorNode.name} → {pathTargetRawNode.name} (
                {connectionPath.steps.length} hops)
              </span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Desktop Floating Node Inspector */}
      {activeInspectorNode && (
        <div className="hidden lg:block">
          <div className="absolute right-4 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-20 max-h-[calc(100dvh-9.5rem)] w-84 touch-pan-y overflow-y-auto rounded-2xl border border-border/80 bg-card/92 p-4 shadow-xl backdrop-blur-md">
            <div className="space-y-3.5">
              {renderNodeSummary(activeInspectorNode, true)}
              <div className="border-t border-border/70 pt-3">
                {renderNodeDetails(activeInspectorNode)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right Floating Zoom, Fit, Key & Reset Controls */}
      <div
        ref={keyContainerRef}
        className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] right-3 z-10 sm:right-4"
      >
        {keyOpen && (
          <div
            role="dialog"
            aria-label="Bible Graph key"
            className="absolute bottom-[calc(100%+8px)] right-0 w-56 space-y-2.5 rounded-xl border border-border/80 bg-popover/96 p-3 text-xs text-muted-foreground shadow-lg backdrop-blur-md"
          >
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Nodes
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(['person', 'event', 'location', 'group'] as const).map((kind) => (
                  <span key={kind} className="inline-flex items-center gap-1.5 text-foreground">
                    <BibleEntityShapeGlyph type={kind} />
                    <span>{BIBLE_ENTITY_META[kind].pluralLabel}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/65 pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Connections
              </p>
              <div className="space-y-1">
                <span className="flex items-center gap-2 text-foreground">
                  <span className="inline-block w-4 border-t-2 border-dashed border-entity-person/80" />
                  <span>Family</span>
                </span>
                <span className="flex items-center gap-2 text-foreground">
                  <span className="inline-block w-4 border-t-2 border-dotted border-entity-place/80" />
                  <span>Born / Died</span>
                </span>
                <span className="flex items-center gap-2 text-foreground">
                  <span className="inline-block w-4 border-t-2 border-dashed border-entity-event/80" />
                  <span>Story Arc</span>
                </span>
              </div>
            </div>

            <p className="border-t border-border/65 pt-2 text-[10px] text-muted-foreground">
              Theographic Bible Metadata
            </p>
          </div>
        )}

        <div className="flex items-center gap-1 rounded-xl border border-border/80 bg-card/88 p-1 shadow-md backdrop-blur-md">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 sm:h-8 sm:w-8"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => {
              hapticTap()
              canvasRef.current?.zoomIn()
            }}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 sm:h-8 sm:w-8"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => {
              hapticTap()
              canvasRef.current?.zoomOut()
            }}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 sm:h-8 sm:w-8"
            aria-label="Fit graph to view"
            title="Fit to view"
            onClick={() => {
              hapticTap()
              canvasRef.current?.zoomToFit()
            }}
          >
            <Scan className="h-3.5 w-3.5" />
          </Button>
          <span className="mx-0.5 h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
          <Button
            type="button"
            variant={keyOpen ? 'secondary' : 'ghost'}
            size="icon"
            className={cn('h-9 w-9 shrink-0 sm:h-8 sm:w-8', keyOpen && 'text-primary')}
            aria-expanded={keyOpen}
            aria-label="Toggle graph key"
            title="Graph key"
            onClick={() => {
              hapticTap()
              setKeyOpen((prev) => !prev)
            }}
          >
            <Info className="h-3.5 w-3.5" />
          </Button>
          {isFiltered && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 text-primary sm:h-8 sm:w-8"
              aria-label="Reset filters and view"
              title="Reset filters"
              onClick={handleResetView}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Multi-Snap Bottom Drawer (Peek → Half → Full Screen) */}
      <ExplorerBottomSheet
        open={Boolean(activeInspectorNode)}
        title={activeInspectorNode?.name ?? 'Node details'}
        itemKey={activeInspectorNode?.id ?? null}
        requestedSnap={requestedSheetSnap}
        summary={activeInspectorNode ? renderNodeSummary(activeInspectorNode, false) : null}
        details={activeInspectorNode ? renderNodeDetails(activeInspectorNode) : null}
        onClose={() => {
          setSelectedNodeId(null)
          setPathTargetId(null)
          setPathPickerOpen(false)
          setIsolateNeighborhood(false)
          setRequestedSheetSnap(null)
        }}
      />
    </div>
  )
}

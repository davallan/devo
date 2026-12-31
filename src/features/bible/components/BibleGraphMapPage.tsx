import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Clock,
  Focus,
  GitBranch,
  GraphStar,
  Info,
  MapPin,
  Minus,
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
  fetchBibleGraphMapDataset,
  findShortestConnectionPath,
  getFullNodeNeighborhood,
  getGraphSearchContextIndex,
  type GraphNodeType,
  type NodeNeighborSummary,
  type NodeTypeVisibility,
  type RawBibleGraphNode,
  scoreGraphSearchContext,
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

const STARTER_HUBS: ReadonlyArray<{ id: string; label: string; type: GraphNodeType }> = [
  { id: 'jesus_905', label: 'Jesus Christ', type: 'person' },
  { id: 'paul_2479', label: 'Paul', type: 'person' },
  { id: 'david_994', label: 'David', type: 'person' },
  { id: 'moses_2108', label: 'Moses', type: 'person' },
  { id: 'jerusalem_636', label: 'Jerusalem', type: 'location' },
  { id: 'apostles', label: 'Apostles', type: 'group' },
]

const FEATURED_PATHS: ReadonlyArray<{
  id: string
  label: string
  startId: string
  endId: string
  visibility: NodeTypeVisibility
}> = [
  {
    id: 'adam-to-jesus',
    label: 'Adam → Jesus Christ',
    startId: 'adam_78',
    endId: 'jesus_905',
    visibility: { person: true, event: false, location: false, group: false },
  },
  {
    id: 'noah-to-moses',
    label: 'Noah → Moses',
    startId: 'noah_2210',
    endId: 'moses_2108',
    visibility: { person: true, event: false, location: false, group: false },
  },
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
    const selectedEra: BiblicalEraId = search.era ?? snapshot?.selectedEra ?? 'all'
    const book = search.book ?? (hasUrlParams ? undefined : snapshot?.book)
    const testament = book
      ? undefined
      : (search.testament ?? (hasUrlParams ? undefined : snapshot?.testament))
    const selectedNodeId: string | null = search.focus ?? snapshot?.selectedNodeId ?? null
    const pathTargetId: string | null =
      search.pathTo ?? (hasUrlParams ? null : (snapshot?.pathTargetId ?? null))
    // Default to neighborhood isolation when navigating directly to a specific node (e.g. from a standalone entry page),
    // while preserving the user's explicit choice on Back-navigation or traced-path links.
    const isolateNeighborhood =
      search.isolate ??
      (historySnapshot
        ? historySnapshot.isolateNeighborhood
        : hasUrlParams
          ? Boolean(search.focus && !search.pathTo)
          : (snapshot?.isolateNeighborhood ?? false))
    const isolateDepth: 1 | 2 =
      search.depth ?? (hasUrlParams ? 1 : (snapshot?.isolateDepth ?? 1))
    const viewport: GraphViewport | null = snapshot?.viewport ?? null

    return {
      visibility,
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
    const nextBook = scopeBook
    const nextTestament = scopeBook ? undefined : scopeTestament
    const nextFocus = selectedNodeId ?? undefined
    const nextPathTo = nextFocus && pathTargetId ? pathTargetId : undefined
    const nextLayers = serializeGraphLayersParam(visibility)
    const nextIsolate = isolateNeighborhood && nextFocus ? true : undefined
    const nextDepth = nextFocus && isolateDepth === 2 ? 2 : undefined

    if (
      search.era !== nextEra ||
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
    selectedEra,
    scopeTestament,
    scopeBook,
    selectedNodeId,
    pathTargetId,
    isolateNeighborhood,
    isolateDepth,
    search.era,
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
      if (exploreOpen || mobileControlsOpen || keyOpen) {
        e.preventDefault()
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
    return findShortestConnectionPath(dataset, selectedNodeId, pathTargetId, visibility)
  }, [dataset, selectedNodeId, pathTargetId, visibility])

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
      if (effectiveIsolateNodeId === targetId) {
        canvasRef.current?.zoomToFit()
      } else {
        canvasRef.current?.focusNode(targetId)
      }
      pendingFocusIdRef.current = null
    }, 340)
    return () => window.clearTimeout(timer)
  }, [projectedGraph, connectionPath, effectiveIsolateNodeId])

  const searchContextIndex = useMemo(() => getGraphSearchContextIndex(dataset), [dataset])

  const rankNodes = useCallback(
    (rawQuery: string, excludeId?: string | null) => {
      if (!dataset) return []
      const q = rawQuery.trim().toLowerCase()
      if (q.length < 2) return []
      const tokens = q.includes(' ') ? q.split(/\s+/).filter(Boolean).slice(0, 4) : []

      const scored: Array<{ score: number; node: RawBibleGraphNode }> = []
      for (const node of dataset.nodes) {
        if (excludeId && node.id === excludeId) continue
        const ctx = searchContextIndex.get(node.id)
        if (!ctx) continue
        const baseScore = scoreGraphSearchContext(ctx, q, tokens)
        if (baseScore === 0) continue
        const score = baseScore + (visibility[node.type] ? 40 : 0)
        scored.push({ score, node })
      }
      scored.sort((a, b) => b.score - a.score)
      return scored.slice(0, 8).map((s) => s.node)
    },
    [dataset, searchContextIndex, visibility],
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
      if (pathTargetId) {
        pendingFitPathRef.current = true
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

  const applyFeaturedPath = (preset: (typeof FEATURED_PATHS)[number]) => {
    hapticTap()
    setExploreOpen(false)
    setMobileControlsOpen(false)
    setPathPickerOpen(false)
    setPathSearchQuery('')
    setSearchQuery('')
    setSearchFocused(false)
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setIsolateNeighborhood(false)
    setVisibility({ ...preset.visibility })
    setSelectedNodeId(preset.startId)
    setPathTargetId(preset.endId)
    pendingFocusIdRef.current = null
    pendingFitPathRef.current = true
  }

  const handleResetView = () => {
    hapticTap()
    latestViewportRef.current = null
    clearLatestGraphMapSnapshot(historyKey)
    setVisibility({ ...DEFAULT_VISIBILITY })
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setSelectedNodeId(null)
    setPathTargetId(null)
    setPathPickerOpen(false)
    setIsolateNeighborhood(false)
    setIsolateDepth(1)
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
    const entryParams = {
      type:
        node.type === 'person'
          ? 'people'
          : node.type === 'location'
            ? 'places'
            : node.type === 'event'
              ? 'events'
              : 'groups',
      id: node.id,
    } as const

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

        {/* Action Row — clean single-line layout (stable width in both isolated and full-graph modes) */}
        <div className="flex items-center gap-1.5">
          {isVisibleInCanvas && (
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 min-w-0 flex-1 gap-1.5 px-2.5 text-xs sm:h-8"
                onClick={() => {
                  hapticTap()
                  setIsolateNeighborhood((prev) => !prev)
                }}
              >
                <Focus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{isolateNeighborhood ? 'Full graph' : 'Isolate'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(
                  'h-9 shrink-0 gap-1 px-2.5 text-xs tabular-nums sm:h-8',
                  isolateDepth === 2 && 'border-primary/50 text-primary',
                )}
                aria-label={`${isolateDepth}-hop focus — switch to ${isolateDepth === 1 ? 2 : 1}-hop`}
                title={`${isolateDepth}-hop connections (click for ${isolateDepth === 1 ? 2 : 1}-hop)`}
                onClick={() => {
                  hapticTap()
                  setIsolateDepth((d) => (d === 1 ? 2 : 1))
                }}
              >
                <GraphStar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isolateDepth}</span>
              </Button>
            </div>
          )}
          <Button
            asChild
            variant="outline"
            size="sm"
            className={cn(
              'h-9 shrink-0 gap-1 px-2.5 text-xs sm:h-8',
              !isVisibleInCanvas && 'flex-1',
            )}
            onClick={() => {
              hapticTap()
              persistSnapshot()
            }}
          >
            <Link to="/bible/graph/$type/$id" params={entryParams}>
              <span>Details</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  const renderNodeDetails = (node: RawBibleGraphNode) => {
    return (
      <div className="space-y-3.5">
        {typeof node.lat === 'number' && typeof node.lng === 'number' && (
          <div className="flex items-center text-xs">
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

        {/* Dedicated Path Explorer Section */}
        <div className="space-y-2">
          {!pathPickerOpen && !pathTargetRawNode ? (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                setPathPickerOpen(true)
                setRequestedSheetSnap('half')
              }}
              className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/65 px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                <Route className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">Trace connection path…</span>
              </span>
              <span className="shrink-0 text-[11px] font-medium text-muted-foreground">Find</span>
            </button>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-primary/35 bg-primary/6 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
                  <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {pathPickerOpen
                      ? `Path from ${node.name}`
                      : pathTargetRawNode
                        ? connectionPath
                          ? `${connectionPath.steps.length} ${connectionPath.steps.length === 1 ? 'hop' : 'hops'} to ${pathTargetRawNode.name}`
                          : `No path to ${pathTargetRawNode.name}`
                        : 'Path Explorer'}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!pathPickerOpen && connectionPath && (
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
                  {!pathPickerOpen && pathTargetRawNode && (
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap()
                        setPathPickerOpen(true)
                      }}
                      className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Change
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap()
                      if (pathPickerOpen) {
                        setPathPickerOpen(false)
                        setPathSearchQuery('')
                      } else {
                        setPathTargetId(null)
                      }
                    }}
                    className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    {pathPickerOpen ? 'Cancel' : 'Clear'}
                  </button>
                </div>
              </div>

              {pathPickerOpen && (
                <>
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
                        const candSub = searchContextIndex.get(cand.id)?.subtitle ?? candMeta.label
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => tracePathTo(cand)}
                            className="flex min-h-9 w-full cursor-pointer items-start gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                          >
                            <BibleEntityIcon type={cand.type} className="mt-0.5 h-3.5 w-3.5" />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate font-medium text-foreground">
                                {cand.name}
                              </span>
                              <span className="truncate text-[10px] text-muted-foreground">
                                {candSub}
                              </span>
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
                </>
              )}

              {!pathPickerOpen && pathTargetRawNode && !connectionPath && hiddenLayerCount > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Hidden node types are excluded from path tracing. Enable more types above to find
                  indirect connections.
                </p>
              )}

              {!pathPickerOpen && connectionPath && (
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
        </div>

        {/* Categorized Connections */}
        {selectedNeighborhood && (
          <div className="space-y-3">
            <NeighborSection
              title="Parents"
              items={selectedNeighborhood.parents}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Spouses"
              items={selectedNeighborhood.spouses}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Siblings"
              items={selectedNeighborhood.siblings}
              visibility={visibility}
              onSelect={jumpToNode}
            />
            <NeighborSection
              title="Children"
              items={selectedNeighborhood.children}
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
              title="Related Geography"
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
  const activeLayerSummary =
    hiddenLayerCount === 0
      ? 'All'
      : (['person', 'event', 'location', 'group'] as const)
          .filter((t) => visibility[t])
          .map((t) => BIBLE_ENTITY_META[t].pluralLabel)
          .join(', ')

  const renderNodeTypeToggles = (variant: 'inline' | 'mobile' = 'inline') => {
    const hasHiddenLayer = hiddenLayerCount > 0
    return (
      <div
        role="group"
        aria-label="Toggle node types"
        className={cn(
          'pointer-events-auto inline-flex items-center gap-1',
          variant === 'mobile' && 'flex-wrap',
        )}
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
              aria-label={`${active ? 'Hide' : 'Show'} ${meta.pluralLabel}`}
              onClick={() => toggleNodeType(type)}
              className={cn(
                'group relative inline-flex cursor-pointer items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                variant === 'inline' ? 'h-8 w-8' : 'h-10 w-10',
                !active
                  ? 'border-transparent bg-transparent text-muted-foreground/50 opacity-45 hover:bg-accent/60 hover:text-foreground hover:opacity-90'
                  : hasHiddenLayer
                    ? meta.activePillClass
                    : variant === 'inline'
                      ? 'border-transparent bg-transparent hover:bg-accent/65'
                      : 'border-border/75 bg-background/70 hover:bg-accent/65',
              )}
            >
              <BibleEntityIcon
                type={type}
                colored={active}
                className={cn('h-4 w-4', !active && 'text-muted-foreground')}
              />
              <span
                role="tooltip"
                className="pointer-events-none absolute left-1/2 top-[calc(100%+7px)] z-30 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border/85 bg-popover/96 px-2 py-0.5 text-[11px] font-medium text-popover-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
              >
                {meta.pluralLabel}
                {projectedGraph ? ` · ${active ? count.toLocaleString() : 'Off'}` : ''}
              </span>
            </button>
          )
        })}
        {hasHiddenLayer && (
          <button
            type="button"
            aria-label="Show all node types"
            onClick={() => {
              hapticTap()
              setVisibility({ ...DEFAULT_VISIBILITY })
            }}
            className={cn(
              'group relative inline-flex cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              variant === 'inline' ? 'ml-0.5 h-7 w-7' : 'h-10 w-10',
            )}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span
              role="tooltip"
              className="pointer-events-none absolute left-1/2 top-[calc(100%+7px)] z-30 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border/85 bg-popover/96 px-2 py-0.5 text-[11px] font-medium text-popover-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
            >
              All types
            </span>
          </button>
        )}
      </div>
    )
  }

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
          selectedNodeId={selectedNodeId}
          focusDepth={isolateDepth}
          highlightedPath={connectionPath}
          hasRightOverlay={Boolean(activeInspectorNode)}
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

      {/* Unified Floating Top Header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:px-4">
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5 rounded-2xl border border-border/80 bg-card/88 p-1.5 shadow-lg backdrop-blur-md sm:gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:min-w-[190px] sm:max-w-xs">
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
              className="h-9 w-9 shrink-0 rounded-xl text-foreground hover:bg-accent/70"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Button>

            <div className="min-w-0 flex-1 sm:relative">
              <SearchInput
                value={searchQuery}
                onValueChange={setSearchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => {
                  window.setTimeout(() => setSearchFocused(false), 160)
                }}
                placeholder="Search…"
                aria-label="Jump to node in Bible Graph"
                className="h-9 rounded-xl border-border/65 bg-background/65 shadow-none"
              />
              {searchFocused && searchMatches.length > 0 && (
                <div className="pointer-events-auto absolute left-0 right-0 top-[calc(100%+8px)] z-30 max-h-72 touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-border/85 bg-popover/96 p-1.5 shadow-xl backdrop-blur-md sm:right-auto sm:min-w-full sm:w-[26rem] sm:max-w-[calc(100vw-5rem)]">
                  {searchMatches.map((node) => {
                    const meta = BIBLE_ENTITY_META[node.type]
                    const subtitle = searchContextIndex.get(node.id)?.subtitle ?? meta.label
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => jumpToNode(node)}
                        className="flex min-h-11 w-full cursor-pointer items-start gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent sm:min-h-10 sm:items-center sm:py-1.5"
                      >
                        <BibleEntityIcon type={node.type} className="mt-0.5 h-3.5 w-3.5 sm:mt-0" />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                          <span className="truncate font-medium text-foreground">{node.name}</span>
                          <span className="truncate text-[11px] text-muted-foreground sm:max-w-[54%] sm:shrink-0">
                            {subtitle}
                          </span>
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
              aria-label="Open graph controls, layers, and filters"
              onClick={() => {
                hapticTap()
                setMobileControlsOpen((prev) => !prev)
              }}
              className={cn(
                'relative h-9 w-9 shrink-0 rounded-xl text-foreground hover:bg-accent/70 sm:hidden',
                (mobileControlsOpen || mobileActiveControlCount > 0) &&
                  'bg-primary/10 text-primary',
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
          </div>

          {/* Desktop Inline Era, Book, Node-Type Icons & Explore */}
          <div className="hidden flex-wrap items-center gap-2 sm:flex">
            <span className="h-5 w-px bg-border/80" aria-hidden="true" />
            {renderFilterPickers()}
            <span className="h-5 w-px bg-border/80" aria-hidden="true" />
            {renderNodeTypeToggles('inline')}
            {dataset && (
              <>
                <span className="h-5 w-px bg-border/80" aria-hidden="true" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={exploreOpen}
                  aria-label="Explore hubs and genealogy paths"
                  title="Explore"
                  onClick={() => {
                    hapticTap()
                    setExploreOpen((prev) => !prev)
                  }}
                  className={cn(
                    'h-9 shrink-0 gap-1.5 rounded-xl px-2.5 text-xs text-foreground hover:bg-accent/70',
                    exploreOpen && 'bg-primary/10 text-primary',
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span className="hidden md:inline">Explore</span>
                </Button>
              </>
            )}
          </div>

          {/* Desktop Study Resource Switchers */}
          <div className="ml-auto hidden shrink-0 items-center gap-1 sm:flex">
            <span className="mr-0.5 hidden h-5 w-px bg-border/80 xl:block" aria-hidden="true" />
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-9 shrink-0 gap-1.5 rounded-xl px-2.5 text-xs text-foreground hover:bg-accent/70"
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
              className="h-9 shrink-0 gap-1.5 rounded-xl px-2.5 text-xs text-foreground hover:bg-accent/70"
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
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Node Types ·{' '}
                  <span className="normal-case text-foreground">{activeLayerSummary}</span>
                </p>
                {hiddenLayerCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap()
                      setVisibility({ ...DEFAULT_VISIBILITY })
                    }}
                    className="shrink-0 cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Show all
                  </button>
                )}
              </div>
              {renderNodeTypeToggles('mobile')}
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

            {dataset && (
              <div className="space-y-2.5 border-t border-border/65 pt-2.5">
                <div className="space-y-1.5">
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

                <div className="space-y-1.5 border-t border-border/55 pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Genealogy Paths
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {FEATURED_PATHS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyFeaturedPath(preset)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/8 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/15"
                      >
                        <Route className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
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

        {/* Desktop Collapsible Frosted Quick-Jump Hubs & Featured Paths */}
        {exploreOpen && dataset && (
          <div className="pointer-events-auto mt-2 hidden max-w-lg space-y-2.5 rounded-2xl border border-border/80 bg-card/94 p-3 shadow-xl backdrop-blur-md sm:block">
            <div className="space-y-1.5">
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

            <div className="space-y-1.5 border-t border-border/65 pt-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Genealogy Paths
              </p>
              <div className="flex flex-wrap gap-1.5">
                {FEATURED_PATHS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyFeaturedPath(preset)}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/8 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/15"
                  >
                    <Route className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Active Mode Chips */}
        {(Boolean(isolateNeighborhood && activeInspectorNode) ||
          Boolean(connectionPath && activeInspectorNode && pathTargetRawNode)) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
        )}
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
        className={cn(
          'absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] right-3 sm:right-4',
          keyOpen ? 'z-30' : 'z-10',
        )}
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

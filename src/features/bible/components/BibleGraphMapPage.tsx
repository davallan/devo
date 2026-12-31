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
  MapPin,
  Maximize2,
  Minimize2,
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
import {
  BIBLE_GRAPH_MAP_QUERY_KEY,
  buildVisibleBibleGraph,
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

function NodeShapeGlyph({
  type,
  className,
}: {
  type: GraphNodeType
  className?: string
}) {
  if (type === 'person') {
    return (
      <svg viewBox="0 0 12 12" className={cn('h-3 w-3 shrink-0', className)} aria-hidden="true">
        <circle cx="6" cy="6" r="4.5" fill="currentColor" />
      </svg>
    )
  }
  if (type === 'event') {
    return (
      <svg viewBox="0 0 12 12" className={cn('h-3 w-3 shrink-0', className)} aria-hidden="true">
        <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />
      </svg>
    )
  }
  if (type === 'location') {
    return (
      <svg viewBox="0 0 12 12" className={cn('h-3 w-3 shrink-0', className)} aria-hidden="true">
        <polygon points="6,1 10.33,3.5 10.33,8.5 6,11 1.67,8.5 1.67,3.5" fill="currentColor" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 12 12" className={cn('h-3 w-3 shrink-0', className)} aria-hidden="true">
      <rect x="2" y="2" width="8" height="8" rx="2" fill="currentColor" />
    </svg>
  )
}

const NODE_TYPE_META: Record<
  GraphNodeType,
  {
    label: string
    pluralLabel: string
    colorClass: string
    activePillClass: string
  }
> = {
  person: {
    label: 'Person',
    pluralLabel: 'People',
    colorClass: 'text-amber-700 dark:text-amber-400',
    activePillClass:
      'border-amber-600/45 bg-amber-500/12 text-foreground dark:border-amber-400/45 dark:bg-amber-400/14',
  },
  event: {
    label: 'Event',
    pluralLabel: 'Events',
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    activePillClass:
      'border-indigo-600/45 bg-indigo-500/12 text-foreground dark:border-indigo-400/45 dark:bg-indigo-400/14',
  },
  location: {
    label: 'Location',
    pluralLabel: 'Locations',
    colorClass: 'text-teal-700 dark:text-teal-400',
    activePillClass:
      'border-teal-600/45 bg-teal-500/12 text-foreground dark:border-teal-400/45 dark:bg-teal-400/14',
  },
  group: {
    label: 'Group',
    pluralLabel: 'Groups',
    colorClass: 'text-pink-700 dark:text-pink-400',
    activePillClass:
      'border-pink-600/45 bg-pink-500/12 text-foreground dark:border-pink-400/45 dark:bg-pink-400/14',
  },
}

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
                  ? `Click to reveal ${NODE_TYPE_META[item.node.type].pluralLabel} and focus ${item.node.name}`
                  : item.node.name
              }
            >
              <NodeShapeGlyph
                type={item.node.type}
                className={NODE_TYPE_META[item.node.type].colorClass}
              />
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
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [requestedSheetSnap, setRequestedSheetSnap] = useState<SheetSnapPoint | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)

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

  // Lock background scroll & support Escape to exit fullscreen mode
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

  const applyPresetPaulsMinistry = () => {
    hapticTap()
    setPathTargetId(null)
    setPathPickerOpen(false)
    setIsolateNeighborhood(false)
    setVisibility({ ...DEFAULT_VISIBILITY })
    setSelectedEra('all')
    setScopeTestament(undefined)
    setScopeBook('ACT')
    setLayoutMode('web')
    setSelectedNodeId('paul_2479')
    pendingFocusIdRef.current = null
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 380)
  }

  const applyPresetAbrahamToJesus = () => {
    hapticTap()
    setIsolateNeighborhood(false)
    setVisibility({ ...DEFAULT_VISIBILITY })
    setSelectedEra('all')
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setLayoutMode('web')
    setSelectedNodeId('abraham_58')
    setPathTargetId('jesus_905')
    setRequestedSheetSnap('half')
    pendingFitPathRef.current = true
  }

  const applyPresetExodusTimeline = () => {
    hapticTap()
    setPathTargetId(null)
    setPathPickerOpen(false)
    setIsolateNeighborhood(false)
    setVisibility({ ...DEFAULT_VISIBILITY })
    setScopeBook(undefined)
    setScopeTestament(undefined)
    setSelectedEra('exodus')
    setLayoutMode('timeline')
    setSelectedNodeId('moses_2108')
    pendingFocusIdRef.current = null
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 380)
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
    setSearchQuery('')
    window.setTimeout(() => canvasRef.current?.zoomToFit(), 260)
  }

  const toggleFullscreen = () => {
    hapticTap()
    setIsFullscreen((prev) => !prev)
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
    const meta = NODE_TYPE_META[node.type]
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
                <NodeShapeGlyph type={node.type} className={meta.colorClass} />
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
              <div className="max-h-44 space-y-0.5 overflow-y-auto">
                {pathSearchMatches.map((cand) => {
                  const candMeta = NODE_TYPE_META[cand.type]
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => tracePathTo(cand)}
                      className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-accent"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <NodeShapeGlyph type={cand.type} className={candMeta.colorClass} />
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
                          <NodeShapeGlyph
                            type={hub.type}
                            className={NODE_TYPE_META[hub.type].colorClass}
                          />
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
                        <NodeShapeGlyph
                          type={step.fromNode.type}
                          className={NODE_TYPE_META[step.fromNode.type].colorClass}
                        />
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
                      <NodeShapeGlyph
                        type={step.toNode.type}
                        className={NODE_TYPE_META[step.toNode.type].colorClass}
                      />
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
                <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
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
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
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

  const renderNodeTypeToggles = () => (
    <div
      role="group"
      aria-label="Toggle node types"
      className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap"
    >
      {(['person', 'event', 'location', 'group'] as const).map((type) => {
        const meta = NODE_TYPE_META[type]
        const active = visibility[type]
        const count = projectedGraph?.countsByType[type] ?? 0
        return (
          <button
            key={type}
            type="button"
            aria-pressed={active}
            onClick={() => toggleNodeType(type)}
            className={cn(
              'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? meta.activePillClass
                : 'border-border/80 bg-card/50 text-muted-foreground opacity-70 hover:opacity-100',
            )}
          >
            <NodeShapeGlyph
              type={type}
              className={active ? meta.colorClass : 'text-muted-foreground'}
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

  const renderFilterSearchControls = () => (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="hidden sm:flex sm:items-center sm:gap-2">{renderFilterPickers()}</div>

        <div className="relative min-w-0 flex-1 lg:w-56 lg:flex-none">
          <SearchInput
            value={searchQuery}
            onValueChange={setSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setSearchFocused(false), 160)
            }}
            placeholder="Jump to node…"
            aria-label="Jump to node in Bible Graph"
          />
          {searchFocused && searchMatches.length > 0 && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg">
              {searchMatches.map((node) => {
                const meta = NODE_TYPE_META[node.type]
                return (
                  <button
                    key={node.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => jumpToNode(node)}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <NodeShapeGlyph type={node.type} className={meta.colorClass} />
                      <span className="truncate font-medium text-foreground">{node.name}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{meta.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <Button
          type="button"
          variant={mobileFiltersOpen || activeFilterCount > 0 ? 'secondary' : 'outline'}
          size="sm"
          aria-expanded={mobileFiltersOpen}
          aria-label="Toggle Era and Book filters"
          onClick={() => {
            hapticTap()
            setMobileFiltersOpen((prev) => !prev)
          }}
          className={cn(
            'h-10 shrink-0 gap-1.5 px-3 text-xs sm:hidden',
            activeFilterCount > 0 && 'border-primary/40 text-primary',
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
      </div>

      {mobileFiltersOpen && <div className="sm:hidden">{renderFilterPickers()}</div>}
    </div>
  )

  return (
    <div className="space-y-3.5 pb-6">
      <PageHeader
        title="Bible Graph"
        subtitle="Connections across Scripture"
        onBack={handleBack}
        backLabel="Back"
        actions={
          <div className="flex items-center gap-1.5">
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
              <Link to="/bible/map">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Map</span>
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

      {/* Controls Bar (inline mode) */}
      {!isFullscreen && (
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          {renderNodeTypeToggles()}
          {renderFilterSearchControls()}
        </div>
      )}

      {/* Main Interactive Canvas Surface (switches cleanly between inline card and full-viewport overlay without remounting the canvas) */}
      <div
        className={cn(
          isFullscreen
            ? 'fixed inset-0 z-[45] flex flex-col bg-background'
            : 'relative overflow-hidden rounded-2xl border border-border/80 bg-card/75 shadow-xs backdrop-blur-xs',
        )}
      >
        {isFullscreen && (
          <div className="z-30 flex flex-col gap-2 border-b border-border/75 bg-card/92 px-3 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] backdrop-blur-md sm:px-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">{renderNodeTypeToggles()}</div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden h-9 shrink-0 gap-1.5 px-2.5 text-xs sm:inline-flex xl:hidden"
                aria-label="Exit fullscreen mode"
                onClick={toggleFullscreen}
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exit</span>
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{renderFilterSearchControls()}</div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden h-9 shrink-0 gap-1.5 px-3 text-xs xl:inline-flex"
                aria-label="Exit fullscreen mode"
                onClick={toggleFullscreen}
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exit</span>
              </Button>
            </div>
          </div>
        )}

        {datasetQuery.isPending ? (
          <div
            className={cn(
              'flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground',
              isFullscreen
                ? 'min-h-0 flex-1'
                : 'h-[58dvh] min-h-[380px] sm:h-[68dvh] sm:min-h-[520px]',
            )}
          >
            <GitBranch className="h-6 w-6 animate-pulse text-primary/70" aria-hidden="true" />
            <span>Building interactive Scripture graph…</span>
          </div>
        ) : datasetQuery.isError || !projectedGraph ? (
          <div
            className={cn(
              'flex flex-col items-center justify-center gap-3 px-4 text-center',
              isFullscreen ? 'min-h-0 flex-1' : 'h-[48dvh] min-h-[320px]',
            )}
          >
            <p className="text-sm text-muted-foreground">
              Could not load the Bible Graph dataset.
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
            key="bible-graph-canvas-stage"
            className={cn(
              'relative w-full',
              isFullscreen
                ? 'min-h-0 flex-1'
                : 'h-[64dvh] min-h-[420px] sm:h-[68dvh] sm:min-h-[520px]',
            )}
          >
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
                if (!id) {
                  setIsolateNeighborhood(false)
                  setPathTargetId(null)
                }
              }}
              className="h-full w-full"
            />

            {/* Top-left Status & Active Mode Pills */}
            <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-96px)] flex-col items-start gap-1.5">
              <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-2xs backdrop-blur-sm">
                <span className="tabular-nums text-foreground">
                  {projectedGraph.nodes.length} nodes · {projectedGraph.links.length} links
                </span>
                {layoutMode === 'timeline' ? (
                  <span className="hidden text-muted-foreground sm:inline">
                    · Chronological eras
                  </span>
                ) : (
                  projectedGraph.edgeModeNote && (
                    <span className="hidden text-muted-foreground sm:inline">
                      · {projectedGraph.edgeModeNote}
                    </span>
                  )
                )}
              </div>

              {isolateNeighborhood && activeInspectorNode && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap()
                    setIsolateNeighborhood(false)
                  }}
                  className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-[11px] font-medium text-primary shadow-2xs backdrop-blur-sm transition-colors hover:bg-primary/20"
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
                  className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/45 bg-primary/15 px-3 py-1 text-[11px] font-medium text-primary shadow-2xs backdrop-blur-sm transition-colors hover:bg-primary/20"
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

            {/* Desktop Floating Node Inspector */}
            {activeInspectorNode && (
              <div className="hidden lg:block">
                <div className="absolute right-3 top-3 z-20 max-h-[calc(100%-76px)] w-84 overflow-y-auto rounded-xl border border-border/85 bg-card/95 p-4 shadow-lg backdrop-blur-md">
                  <div className="space-y-3.5">
                    {renderNodeSummary(activeInspectorNode, true)}
                    <div className="border-t border-border/70 pt-3">
                      {renderNodeDetails(activeInspectorNode)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom-right Layout, Zoom, Fit & Fullscreen Controls */}
            <div className="absolute bottom-3 right-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-xl border border-border/80 bg-card/90 p-1 shadow-xs backdrop-blur-sm">
              <SegmentedControl
                layout="inline"
                size="sm"
                ariaLabel="Graph layout mode"
                options={LAYOUT_OPTIONS}
                value={layoutMode}
                onChange={setLayoutMode}
              />
              <span className="mx-0.5 h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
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
                className="h-8 w-8 shrink-0"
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
                className="h-8 w-8 shrink-0"
                aria-label="Fit graph to view"
                title="Fit to view"
                onClick={() => {
                  hapticTap()
                  canvasRef.current?.zoomToFit()
                }}
              >
                <Scan className="h-3.5 w-3.5" />
              </Button>
              {isFiltered && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 text-primary"
                  aria-label="Reset filters and view"
                  title="Reset filters"
                  onClick={handleResetView}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
              <span className="mx-0.5 h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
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

            {/* Subtle interaction hint in bottom-left on desktop */}
            {!activeInspectorNode && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-full border border-border/70 bg-card/85 px-3 py-1 text-[11px] text-muted-foreground backdrop-blur-sm lg:block">
                {isFullscreen
                  ? 'Click a node to inspect · Drag nodes · Scroll to zoom · Esc to exit'
                  : 'Click a node to inspect · Drag nodes · Scroll to zoom'}
              </div>
            )}
          </div>
        )}

        {/* Fullscreen Edge Key Footer */}
        {isFullscreen && (
          <div className="z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border/75 bg-card/92 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] text-[11px] text-muted-foreground backdrop-blur-md sm:px-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t border-dashed border-amber-600/80 dark:border-amber-400/80" />
                <span>Family</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t border-dotted border-teal-600/80 dark:border-teal-400/80" />
                <span>Born / Died</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t border-dashed border-indigo-600/75 dark:border-indigo-400/75" />
                <span>Story Arc</span>
              </span>
            </div>
            <span className="hidden sm:inline">Theographic Bible Metadata</span>
          </div>
        )}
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

      {/* Guided Exploration Presets & Quick-Start Hubs when nothing is selected */}
      {!activeInspectorNode && dataset && (
        <div className="space-y-2 px-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Explore:</span>
            </span>
            <button
              type="button"
              onClick={applyPresetPaulsMinistry}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/8 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Book of Acts (Paul)</span>
            </button>
            <button
              type="button"
              onClick={applyPresetAbrahamToJesus}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/8 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <Route className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Abraham → Jesus (Path)</span>
            </button>
            <button
              type="button"
              onClick={applyPresetExodusTimeline}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/8 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exodus Flow (Era)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Jump to:</span>
            {STARTER_HUBS.map((hub) => {
              const raw = dataset.nodes.find((n) => n.id === hub.id)
              if (!raw) return null
              const meta = NODE_TYPE_META[hub.type]
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => jumpToNode(raw)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/75 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <NodeShapeGlyph type={hub.type} className={meta.colorClass} />
                  <span>{hub.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Compact Edge Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-0.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t border-dashed border-amber-600/80 dark:border-amber-400/80" />
            <span>Family</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t border-dotted border-teal-600/80 dark:border-teal-400/80" />
            <span>Born / Died</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t border-dashed border-indigo-600/75 dark:border-indigo-400/75" />
            <span>Story Arc</span>
          </span>
        </div>
        <span>Theographic Bible Metadata</span>
      </div>
    </div>
  )
}

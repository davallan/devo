import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react'
import { forceCollide, forceX, forceY } from 'd3-force'
import ForceGraph from 'force-graph'
import {
  hexToRgba,
  readEntityCanvasColors,
} from '@/features/bible/lib/bibleEntityTheme'
import {
  type ConnectionPathResult,
  getEdgeEndpointId,
  getUndirectedPairKey,
  type GraphLayoutMode,
  type GraphNodeType,
  type ProjectedBibleGraph,
  TIMELINE_ERA_BANDS,
  type VisibleGraphEdge,
  type VisibleGraphNode,
} from '@/features/bible/lib/bibleGraphMap'
import {
  getSavedGraphNodePositions,
  type GraphViewport,
} from '@/features/bible/lib/graphMapMemory'

export interface BibleGraphCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  zoomToFit: () => void
  fitNodes: (nodeIds: readonly string[]) => void
  focusNode: (nodeId: string) => void
  getViewport: () => GraphViewport | null
}

interface BibleGraphCanvasProps {
  graph: ProjectedBibleGraph
  layoutMode: GraphLayoutMode
  selectedNodeId: string | null
  /** Active neighborhood isolation depth (`1` or `2`), or `null` when showing the full graph. */
  isolateDepth?: 1 | 2 | null
  highlightedPath?: ConnectionPathResult | null
  /** True when the desktop right-side floating inspector overlay is open. */
  hasRightOverlay?: boolean
  initialViewport?: GraphViewport | null
  onSelectNode: (nodeId: string | null) => void
  onHoverNode?: (nodeId: string | null) => void
  onViewportChange?: (viewport: GraphViewport) => void
  className?: string
}

/** Desktop floating inspector width (`w-84` = 336px + `right-4` = 16px) shown at `lg:` (`>= 1024px`). */
const DESKTOP_RIGHT_SIDEBAR_INSET_PX = 352
const DESKTOP_SIDEBAR_MIN_VIEWPORT_PX = 1024

function getDesktopRightInset(containerWidth: number, hasOverlay: boolean): number {
  if (!hasOverlay || typeof window === 'undefined') return 0
  if (window.innerWidth < DESKTOP_SIDEBAR_MIN_VIEWPORT_PX) return 0
  return Math.min(DESKTOP_RIGHT_SIDEBAR_INSET_PX, Math.floor(containerWidth * 0.45))
}

interface CanvasThemePalette {
  isDark: boolean
  surface: string
  foreground: string
  mutedForeground: string
  border: string
  primary: string
  nodeColors: Record<GraphNodeType, string>
  familyEdgeColor: string
  bioEdgeColor: string
  seqEdgeColor: string
  arcEdgeColor: string
  groupEdgeColor: string
  locEdgeColor: string
  pathEdgeColor: string
  activeEdgeColor: string
  defaultEdgeColor: string
  secondHopEdgeColor: string
  secondHopFamilyEdgeColor: string
  secondHopBioEdgeColor: string
  secondHopSeqEdgeColor: string
  secondHopGroupEdgeColor: string
  secondHopLocEdgeColor: string
  intraFirstHopEdgeColor: string
  whisperEdgeColor: string
  dimEdgeColor: string
  backdropGridColor: string
  backdropBandTint: string
  backdropLabelColor: string
  labelPillBg: string
  labelPillBorder: string
}

function readCanvasPalette(): CanvasThemePalette {
  if (typeof window === 'undefined') {
    const nodeColors = readEntityCanvasColors(null, false)
    return {
      isDark: false,
      surface: '#FFFFFF',
      foreground: '#1C1917',
      mutedForeground: '#78716C',
      border: '#E7E0D6',
      primary: '#7C5338',
      nodeColors,
      familyEdgeColor: hexToRgba(nodeColors.person, 0.54),
      bioEdgeColor: hexToRgba(nodeColors.location, 0.54),
      seqEdgeColor: hexToRgba(nodeColors.event, 0.42),
      arcEdgeColor: hexToRgba(nodeColors.event, 0.48),
      groupEdgeColor: hexToRgba(nodeColors.group, 0.36),
      locEdgeColor: hexToRgba(nodeColors.location, 0.44),
      pathEdgeColor: '#7C5338',
      activeEdgeColor: 'rgba(28, 25, 23, 0.58)',
      defaultEdgeColor: 'rgba(120, 113, 108, 0.2)',
      secondHopEdgeColor: 'rgba(120, 113, 108, 0.28)',
      secondHopFamilyEdgeColor: hexToRgba(nodeColors.person, 0.29),
      secondHopBioEdgeColor: hexToRgba(nodeColors.location, 0.28),
      secondHopSeqEdgeColor: hexToRgba(nodeColors.event, 0.23),
      secondHopGroupEdgeColor: hexToRgba(nodeColors.group, 0.23),
      secondHopLocEdgeColor: hexToRgba(nodeColors.location, 0.25),
      intraFirstHopEdgeColor: 'rgba(120, 113, 108, 0.14)',
      whisperEdgeColor: hexToRgba(nodeColors.event, 0.1),
      dimEdgeColor: 'rgba(120, 113, 108, 0.04)',
      backdropGridColor: 'rgba(120, 113, 108, 0.11)',
      backdropBandTint: 'rgba(120, 113, 108, 0.045)',
      backdropLabelColor: 'rgba(120, 113, 108, 0.52)',
      labelPillBg: 'rgba(255, 255, 255, 0.92)',
      labelPillBorder: 'rgba(28, 25, 23, 0.14)',
    }
  }

  const root = document.documentElement
  const isDark =
    root.classList.contains('dark') || root.getAttribute('data-color-theme') === 'midnight'
  const styles = getComputedStyle(root)
  const getVar = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback

  const surface = getVar('--card', isDark ? '#1C1A17' : '#FFFFFF')
  const foreground = getVar('--foreground', isDark ? '#F5F2EC' : '#1C1917')
  const mutedForeground = getVar('--muted-foreground', isDark ? '#A8A29E' : '#78716C')
  const border = getVar('--border', isDark ? '#2E2A24' : '#E7E0D6')
  const primary = getVar('--primary', isDark ? '#D4A373' : '#7C5338')
  const nodeColors = readEntityCanvasColors(styles, isDark)

  return {
    isDark,
    surface,
    foreground,
    mutedForeground,
    border,
    primary,
    nodeColors,
    familyEdgeColor: hexToRgba(nodeColors.person, isDark ? 0.58 : 0.54),
    bioEdgeColor: hexToRgba(nodeColors.location, isDark ? 0.55 : 0.52),
    seqEdgeColor: hexToRgba(nodeColors.event, isDark ? 0.44 : 0.38),
    arcEdgeColor: hexToRgba(nodeColors.event, isDark ? 0.5 : 0.46),
    groupEdgeColor: hexToRgba(nodeColors.group, isDark ? 0.38 : 0.34),
    locEdgeColor: hexToRgba(nodeColors.location, 0.42),
    pathEdgeColor: primary,
    activeEdgeColor: isDark ? 'rgba(245, 242, 236, 0.68)' : 'rgba(28, 25, 23, 0.56)',
    defaultEdgeColor: isDark ? 'rgba(168, 162, 158, 0.19)' : 'rgba(120, 113, 108, 0.2)',
    secondHopEdgeColor: isDark ? 'rgba(168, 162, 158, 0.28)' : 'rgba(120, 113, 108, 0.28)',
    secondHopFamilyEdgeColor: hexToRgba(nodeColors.person, isDark ? 0.31 : 0.29),
    secondHopBioEdgeColor: hexToRgba(nodeColors.location, isDark ? 0.3 : 0.28),
    secondHopSeqEdgeColor: hexToRgba(nodeColors.event, isDark ? 0.25 : 0.22),
    secondHopGroupEdgeColor: hexToRgba(nodeColors.group, isDark ? 0.25 : 0.22),
    secondHopLocEdgeColor: hexToRgba(nodeColors.location, isDark ? 0.27 : 0.25),
    intraFirstHopEdgeColor: isDark ? 'rgba(168, 162, 158, 0.14)' : 'rgba(120, 113, 108, 0.14)',
    whisperEdgeColor: hexToRgba(nodeColors.event, isDark ? 0.1 : 0.09),
    dimEdgeColor: isDark ? 'rgba(168, 162, 158, 0.04)' : 'rgba(120, 113, 108, 0.045)',
    backdropGridColor: isDark ? 'rgba(168, 162, 158, 0.1)' : 'rgba(120, 113, 108, 0.11)',
    backdropBandTint: isDark ? 'rgba(245, 242, 236, 0.025)' : 'rgba(28, 25, 23, 0.028)',
    backdropLabelColor: isDark ? 'rgba(168, 162, 158, 0.52)' : 'rgba(120, 113, 108, 0.56)',
    labelPillBg: isDark ? 'rgba(24, 22, 19, 0.92)' : 'rgba(255, 255, 255, 0.93)',
    labelPillBorder: isDark ? 'rgba(245, 242, 236, 0.18)' : 'rgba(28, 25, 23, 0.14)',
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function drawNodeShape(
  ctx: CanvasRenderingContext2D,
  type: GraphNodeType,
  x: number,
  y: number,
  r: number,
) {
  if (type === 'person') {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2, false)
  } else if (type === 'event') {
    const d = r * 1.18
    ctx.beginPath()
    ctx.moveTo(x, y - d)
    ctx.lineTo(x + d, y)
    ctx.lineTo(x, y + d)
    ctx.lineTo(x - d, y)
    ctx.closePath()
  } else if (type === 'location') {
    const hr = r * 1.12
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 6
      const px = x + hr * Math.cos(angle)
      const py = y + hr * Math.sin(angle)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  } else {
    // Rounded square for Biblical Groups
    const s = r * 1.85
    drawRoundedRect(ctx, x - s / 2, y - s / 2, s, s, r * 0.45)
  }
}

function drawTimelineBackdrop(
  ctx: CanvasRenderingContext2D,
  globalScale: number,
  palette: CanvasThemePalette,
) {
  ctx.save()
  const bandTop = -360
  const bandBottom = 360

  for (let i = 0; i < TIMELINE_ERA_BANDS.length; i++) {
    const band = TIMELINE_ERA_BANDS[i]!
    const w = band.xEnd - band.xStart

    if (i % 2 === 1) {
      ctx.fillStyle = palette.backdropBandTint
      ctx.fillRect(band.xStart, bandTop, w, bandBottom - bandTop)
    }

    // Vertical divider
    ctx.strokeStyle = palette.backdropGridColor
    ctx.lineWidth = Math.max(0.5, 0.9 / Math.max(0.4, globalScale))
    ctx.beginPath()
    ctx.moveTo(band.xStart, bandTop)
    ctx.lineTo(band.xStart, bandBottom)
    ctx.stroke()

    // Era header watermark at top & bottom of column
    const titleSize = Math.max(8, Math.min(18, 13 / Math.sqrt(Math.max(0.45, globalScale))))
    const subSize = titleSize * 0.72
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    ctx.font = `600 ${titleSize}px "Iowan Old Style", Georgia, serif`
    ctx.fillStyle = palette.backdropLabelColor
    ctx.fillText(band.shortLabel, band.xCenter, bandTop + 18)

    ctx.font = `500 ${subSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
    ctx.fillText(band.rangeLabel, band.xCenter, bandTop + 18 + titleSize * 1.35)
  }

  ctx.restore()
}

export const BibleGraphCanvas = forwardRef<BibleGraphCanvasHandle, BibleGraphCanvasProps>(
  function BibleGraphCanvas(
    {
      graph,
      layoutMode,
      selectedNodeId,
      isolateDepth = null,
      highlightedPath,
      hasRightOverlay = false,
      initialViewport,
      onSelectNode,
      onHoverNode,
      onViewportChange,
      className,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const fgRef = useRef<ForceGraph<VisibleGraphNode, VisibleGraphEdge> | null>(null)
    const paletteRef = useRef<CanvasThemePalette>(readCanvasPalette())
    const hoveredNodeIdRef = useRef<string | null>(null)
    const selectedNodeIdRef = useRef<string | null>(selectedNodeId)
    const isolateDepthRef = useRef<1 | 2 | null>(isolateDepth)
    const highlightedPathRef = useRef<ConnectionPathResult | null>(highlightedPath ?? null)
    const hasRightOverlayRef = useRef<boolean>(hasRightOverlay)
    const layoutModeRef = useRef<GraphLayoutMode>(layoutMode)
    const prevLayoutModeRef = useRef<GraphLayoutMode>(layoutMode)
    const graphRef = useRef<ProjectedBibleGraph>(graph)
    const onSelectRef = useRef(onSelectNode)
    const onHoverRef = useRef(onHoverNode)
    const onViewportChangeRef = useRef(onViewportChange)
    const initialViewportRef = useRef<GraphViewport | null>(initialViewport ?? null)
    const pendingFitRef = useRef<boolean>(!initialViewport)
    const topNeighborsOfFocusRef = useRef<Set<string>>(new Set())
    const redrawTickRef = useRef<boolean>(false)

    const requestRedraw = (fg: ForceGraph<VisibleGraphNode, VisibleGraphEdge> | null) => {
      if (!fg) return
      redrawTickRef.current = !redrawTickRef.current
      // Nudges Kapsule's `notifyRedraw` with zero visual side effects (arrows are disabled)
      fg.linkDirectionalArrowColor(redrawTickRef.current ? '#000' : '#001')
    }

    const syncActiveParticles = (
      fg: ForceGraph<VisibleGraphNode, VisibleGraphEdge>,
      activeId: string | null,
      path: ConnectionPathResult | null,
    ) => {
      // Fresh accessor forces Kapsule to run `updDataPhotons` immediately
      fg.linkDirectionalParticles((link) => {
        const s = getEdgeEndpointId(link.source)
        const t = getEdgeEndpointId(link.target)
        if (path) {
          return path.edgePairKeys.has(getUndirectedPairKey(s, t)) ? 3 : 0
        }
        if (!activeId) return 0
        return s === activeId || t === activeId ? 2 : 0
      })
      requestRedraw(fg)
    }

    useEffect(() => {
      selectedNodeIdRef.current = selectedNodeId
      isolateDepthRef.current = isolateDepth
      highlightedPathRef.current = highlightedPath ?? null
      hasRightOverlayRef.current = hasRightOverlay
      layoutModeRef.current = layoutMode
      graphRef.current = graph
      onSelectRef.current = onSelectNode
      onHoverRef.current = onHoverNode
      onViewportChangeRef.current = onViewportChange
      if (fgRef.current) {
        syncActiveParticles(fgRef.current, selectedNodeId, highlightedPath ?? null)
      }
    }, [
      selectedNodeId,
      isolateDepth,
      highlightedPath,
      hasRightOverlay,
      layoutMode,
      graph,
      onSelectNode,
      onHoverNode,
      onViewportChange,
    ])

    // Recompute top-neighbor label set whenever selection or graph changes
    useEffect(() => {
      const next = new Set<string>()
      if (selectedNodeId) {
        const neighbors = graph.adjacency.get(selectedNodeId)
        if (neighbors) {
          const sorted = Array.from(neighbors)
            .map((id) => graph.nodeById.get(id))
            .filter((n): n is VisibleGraphNode => Boolean(n))
            .sort((a, b) => b.degree - a.degree || b.refs - a.refs)
          for (const n of sorted.slice(0, 18)) {
            next.add(n.id)
          }
        }
      }
      topNeighborsOfFocusRef.current = next
    }, [graph, selectedNodeId])

    const flyToNode = (
      nodeId: string,
      duration = 480,
      minZoom = 2.1,
      desiredZoom = 2.35,
    ) => {
      const fg = fgRef.current
      if (!fg) return
      pendingFitRef.current = false
      const data = fg.graphData()
      const target = data.nodes.find((n) => n.id === nodeId)
      if (!target || typeof target.x !== 'number' || typeof target.y !== 'number') return
      const currentZoom = fg.zoom()
      const targetZoom = currentZoom < minZoom ? desiredZoom : currentZoom
      const containerWidth = containerRef.current?.clientWidth ?? window.innerWidth
      const rightInset = getDesktopRightInset(containerWidth, true)
      const offsetX = rightInset > 0 ? rightInset / (2 * targetZoom) : 0
      fg.centerAt(target.x + offsetX, target.y, duration)
      if (targetZoom !== currentZoom) {
        fg.zoom(targetZoom, duration)
      }
    }

    const fitNodeSubset = (
      predicate: ((n: VisibleGraphNode) => boolean) | undefined,
      options: { duration: number; padding: number; expectInspector: boolean },
    ) => {
      const fg = fgRef.current
      if (!fg) return
      pendingFitRef.current = false
      const container = containerRef.current
      const width = container?.clientWidth ?? window.innerWidth
      const height = container?.clientHeight ?? window.innerHeight
      const rightInset = getDesktopRightInset(width, options.expectInspector)

      if (rightInset <= 0) {
        fg.zoomToFit(options.duration, options.padding, predicate)
        return
      }

      const nodes = fg.graphData().nodes.filter((n) => {
        if (typeof n.x !== 'number' || typeof n.y !== 'number') return false
        return predicate ? predicate(n) : true
      })
      if (nodes.length === 0) return
      if (nodes.length === 1) {
        flyToNode(nodes[0]!.id, options.duration)
        return
      }

      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      for (const n of nodes) {
        if (n.x! < minX) minX = n.x!
        if (n.x! > maxX) maxX = n.x!
        if (n.y! < minY) minY = n.y!
        if (n.y! > maxY) maxY = n.y!
      }

      const topPad = Math.max(options.padding, 84)
      const bottomPad = options.padding
      const usableW = Math.max(160, width - rightInset - options.padding * 2)
      const usableH = Math.max(160, height - topPad - bottomPad)
      const spanX = Math.max(maxX - minX, 1)
      const spanY = Math.max(maxY - minY, 1)
      const targetZoom = Math.max(
        0.2,
        Math.min(3.5, Math.min(usableW / spanX, usableH / spanY)),
      )
      const midX = (minX + maxX) / 2
      const midY = (minY + maxY) / 2
      const cx = midX + rightInset / (2 * targetZoom)
      const cy = midY - (topPad - bottomPad) / (2 * targetZoom)
      fg.centerAt(cx, cy, options.duration)
      fg.zoom(targetZoom, options.duration)
    }

    const readCurrentViewport = (): GraphViewport | null => {
      const fg = fgRef.current
      if (!fg) return null
      const center = fg.centerAt()
      const zoom = fg.zoom()
      if (
        !center ||
        !Number.isFinite(center.x) ||
        !Number.isFinite(center.y) ||
        !Number.isFinite(zoom) ||
        zoom <= 0
      ) {
        return null
      }
      return {
        x: Number(center.x.toFixed(2)),
        y: Number(center.y.toFixed(2)),
        zoom: Number(zoom.toFixed(4)),
      }
    }

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        const fg = fgRef.current
        if (!fg) return
        pendingFitRef.current = false
        fg.zoom(Math.min(12, fg.zoom() * 1.45), 240)
      },
      zoomOut: () => {
        const fg = fgRef.current
        if (!fg) return
        pendingFitRef.current = false
        fg.zoom(Math.max(0.18, fg.zoom() / 1.45), 240)
      },
      zoomToFit: () => {
        fitNodeSubset(undefined, {
          duration: 450,
          padding: 48,
          expectInspector: hasRightOverlayRef.current,
        })
      },
      fitNodes: (nodeIds: readonly string[]) => {
        if (nodeIds.length === 0) return
        const idSet = new Set(nodeIds)
        fitNodeSubset((n) => idSet.has(n.id), {
          duration: 520,
          padding: 72,
          expectInspector: true,
        })
      },
      focusNode: (nodeId: string) => {
        flyToNode(nodeId)
      },
      getViewport: () => readCurrentViewport(),
    }))

    // Initialize ForceGraph instance once
    useEffect(() => {
      const container = containerRef.current
      if (!container) return

      paletteRef.current = readCanvasPalette()
      const fg = new ForceGraph<VisibleGraphNode, VisibleGraphEdge>(container)
      fgRef.current = fg

      const getActiveFocusId = () => selectedNodeIdRef.current ?? hoveredNodeIdRef.current

      const isNeighborOf = (focusId: string, nodeId: string) =>
        focusId === nodeId || Boolean(graphRef.current.adjacency.get(focusId)?.has(nodeId))

      const isLinkConnectedTo = (focusId: string, link: VisibleGraphEdge) => {
        const s = getEdgeEndpointId(link.source)
        const t = getEdgeEndpointId(link.target)
        return s === focusId || t === focusId
      }

      const isLinkInPath = (path: ConnectionPathResult, link: VisibleGraphEdge) => {
        const s = getEdgeEndpointId(link.source)
        const t = getEdgeEndpointId(link.target)
        return path.edgePairKeys.has(getUndirectedPairKey(s, t))
      }

      const isEventsOnlyOverview = () => {
        const c = graphRef.current.countsByType
        return c.event > 0 && c.person === 0 && c.location === 0 && c.group === 0
      }

      const isTwoHopIsolated = () =>
        isolateDepthRef.current === 2 &&
        Boolean(selectedNodeIdRef.current) &&
        !highlightedPathRef.current

      type TwoHopLinkTier = 'hop1' | 'hover-branch' | 'hop2-bridge' | 'hop1-peer' | 'hop2-peer'

      const getTwoHopLinkTier = (sel: string, link: VisibleGraphEdge): TwoHopLinkTier => {
        const s = getEdgeEndpointId(link.source)
        const t = getEdgeEndpointId(link.target)
        if (s === sel || t === sel) return 'hop1'
        const hoveredId = hoveredNodeIdRef.current
        if (hoveredId && hoveredId !== sel && (s === hoveredId || t === hoveredId)) {
          return 'hover-branch'
        }
        const adj = graphRef.current.adjacency.get(sel)
        const sIn1 = Boolean(adj?.has(s))
        const tIn1 = Boolean(adj?.has(t))
        if (sIn1 !== tIn1) return 'hop2-bridge'
        if (sIn1 && tIn1) return 'hop1-peer'
        return 'hop2-peer'
      }

      type DeferredLabel = {
        node: VisibleGraphNode
        x: number
        y: number
        r: number
        alpha: number
        color: string
        isSelected: boolean
        isHovered: boolean
        isInPath: boolean
        pillLabel: boolean
        mutedSecondHopLabel: boolean
      }

      type DeferredHeroNode = {
        node: VisibleGraphNode
        x: number
        y: number
        r: number
        color: string
        isSelected: boolean
        isHovered: boolean
        isInPath: boolean
      }

      const baseLabels: DeferredLabel[] = []
      const focusLabels: DeferredLabel[] = []
      let deferredSelectedNode: DeferredHeroNode | null = null
      let deferredHoveredNode: DeferredHeroNode | null = null

      const drawDeferredLabel = (
        ctx: CanvasRenderingContext2D,
        item: DeferredLabel,
        globalScale: number,
        palette: CanvasThemePalette,
      ) => {
        ctx.save()
        ctx.globalAlpha = item.alpha
        // Keep label text consistently crisp in screen pixels (~10.5–13.5px) across all zoom levels
        const screenFontPx =
          item.isSelected || item.isInPath
            ? 13.5
            : item.isHovered
              ? 13
              : item.mutedSecondHopLabel
                ? 10.5
                : 11.5
        const safeScale = Math.max(0.32, globalScale)
        const fontSize = Math.max(2.6, Math.min(34, screenFontPx / safeScale))
        const weight =
          item.isSelected ||
          item.isHovered ||
          item.isInPath ||
          (!item.mutedSecondHopLabel && item.node.degree >= 10)
            ? 600
            : 500
        ctx.font = `${weight} ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'

        const textY = item.y + item.r * 1.25 + 4 / safeScale
        const labelText =
          item.node.name.length > 34 && !item.isSelected && !item.isHovered && !item.isInPath
            ? `${item.node.name.slice(0, 32)}…`
            : item.node.name

        if (item.pillLabel) {
          const metrics = ctx.measureText(labelText)
          const padX = fontSize * 0.48
          const padY = fontSize * 0.24
          const boxW = metrics.width + padX * 2
          const boxH = fontSize + padY * 2
          drawRoundedRect(ctx, item.x - boxW / 2, textY - padY, boxW, boxH, boxH * 0.42)
          ctx.fillStyle = palette.labelPillBg
          ctx.fill()
          ctx.lineWidth = Math.max(0.45, 1 / safeScale)
          ctx.strokeStyle =
            item.isSelected || item.isInPath ? item.color : palette.labelPillBorder
          ctx.stroke()
          ctx.fillStyle = palette.foreground
          ctx.fillText(labelText, item.x, textY)
        } else {
          ctx.lineJoin = 'round'
          ctx.lineWidth = Math.max(1.2, 3.2 / safeScale)
          ctx.strokeStyle = palette.surface
          ctx.strokeText(labelText, item.x, textY)
          ctx.fillStyle = item.mutedSecondHopLabel ? palette.mutedForeground : palette.foreground
          ctx.fillText(labelText, item.x, textY)
        }
        ctx.restore()
      }

      const drawHeroNode = (
        ctx: CanvasRenderingContext2D,
        hero: DeferredHeroNode,
        globalScale: number,
        palette: CanvasThemePalette,
      ) => {
        ctx.save()
        drawNodeShape(
          ctx,
          hero.node.type,
          hero.x,
          hero.y,
          hero.r + 3.4 / Math.sqrt(Math.max(0.5, globalScale)),
        )
        ctx.fillStyle = hero.isInPath && !hero.isSelected ? palette.pathEdgeColor : hero.color
        ctx.globalAlpha = hero.isSelected || hero.isInPath ? 0.26 : 0.18
        ctx.fill()

        ctx.globalAlpha = 1
        drawNodeShape(ctx, hero.node.type, hero.x, hero.y, hero.r)
        ctx.fillStyle = hero.color
        ctx.fill()
        ctx.lineWidth =
          (hero.isSelected || hero.isInPath ? 2 : 1.15) / Math.sqrt(Math.max(0.6, globalScale))
        ctx.strokeStyle = hero.isSelected || hero.isInPath ? palette.foreground : palette.surface
        ctx.stroke()
        ctx.restore()

        drawDeferredLabel(
          ctx,
          {
            node: hero.node,
            x: hero.x,
            y: hero.y,
            r: hero.r,
            alpha: 1,
            color: hero.color,
            isSelected: hero.isSelected,
            isHovered: hero.isHovered,
            isInPath: hero.isInPath,
            pillLabel: true,
            mutedSecondHopLabel: false,
          },
          globalScale,
          palette,
        )
      }

      fg.backgroundColor('rgba(0,0,0,0)')
        .nodeId('id')
        .autoPauseRedraw(true)
        .enablePointerInteraction(false)
        .enableNodeDrag(false)
        .minZoom(0.18)
        .maxZoom(12)
        .d3AlphaDecay(0.032)
        .d3VelocityDecay(0.34)
        .warmupTicks(80)
        .cooldownTicks(140)
        .nodeLabel('')
        .onRenderFramePre((ctx, globalScale) => {
          baseLabels.length = 0
          focusLabels.length = 0
          deferredSelectedNode = null
          deferredHoveredNode = null
          if (layoutModeRef.current === 'timeline') {
            drawTimelineBackdrop(ctx, globalScale, paletteRef.current)
          }
        })
        .linkWidth((link) => {
          const path = highlightedPathRef.current
          if (path) {
            return isLinkInPath(path, link) ? 2.8 : 0.35
          }
          const base =
            link.kind === 'fam'
              ? 1.35
              : link.kind === 'bio'
                ? 1.25
                : link.kind === 'arc'
                  ? 1.15
                  : link.kind === 'seq'
                    ? layoutModeRef.current === 'timeline' || isEventsOnlyOverview()
                      ? 1.15
                      : 0.65
                    : Math.min(2.4, 0.7 + Math.log2(link.weight + 1) * 0.5)
          if (isTwoHopIsolated() && selectedNodeIdRef.current) {
            const tier = getTwoHopLinkTier(selectedNodeIdRef.current, link)
            if (tier === 'hop1') return Math.max(1.7, base * 1.5)
            if (tier === 'hover-branch') return Math.max(1.35, base * 1.25)
            if (tier === 'hop2-bridge') return Math.max(0.8, Math.min(1.15, base * 0.72))
            if (tier === 'hop1-peer') return 0.7
            return 0.45
          }
          const focusId = getActiveFocusId()
          if (!focusId) return base
          return isLinkConnectedTo(focusId, link) ? Math.max(1.55, base * 1.45) : 0.4
        })
        .linkColor((link) => {
          const palette = paletteRef.current
          const path = highlightedPathRef.current
          if (path) {
            return isLinkInPath(path, link) ? palette.pathEdgeColor : palette.dimEdgeColor
          }
          if (isTwoHopIsolated() && selectedNodeIdRef.current) {
            const tier = getTwoHopLinkTier(selectedNodeIdRef.current, link)
            if (tier === 'hop1' || tier === 'hover-branch') {
              if (link.kind === 'fam') return palette.familyEdgeColor
              if (link.kind === 'bio') return palette.bioEdgeColor
              if (link.kind === 'loc') return palette.locEdgeColor
              if (link.kind === 'gm' || link.kind === 'eg') return palette.groupEdgeColor
              if (link.kind === 'seq') return palette.seqEdgeColor
              if (link.kind === 'arc') return palette.arcEdgeColor
              return palette.activeEdgeColor
            }
            if (tier === 'hop2-bridge') {
              if (link.kind === 'fam') return palette.secondHopFamilyEdgeColor
              if (link.kind === 'bio') return palette.secondHopBioEdgeColor
              if (link.kind === 'loc') return palette.secondHopLocEdgeColor
              if (link.kind === 'gm' || link.kind === 'eg') return palette.secondHopGroupEdgeColor
              if (link.kind === 'seq' || link.kind === 'arc') return palette.secondHopSeqEdgeColor
              return palette.secondHopEdgeColor
            }
            if (tier === 'hop1-peer') return palette.intraFirstHopEdgeColor
            return palette.dimEdgeColor
          }
          const focusId = getActiveFocusId()
          const isHighlighted = focusId ? isLinkConnectedTo(focusId, link) : false

          if (focusId && !isHighlighted) {
            return palette.dimEdgeColor
          }

          if (link.kind === 'fam') return palette.familyEdgeColor
          if (link.kind === 'bio') return palette.bioEdgeColor
          if (link.kind === 'loc') return palette.locEdgeColor
          if (link.kind === 'gm' || link.kind === 'eg') {
            return isHighlighted ? palette.groupEdgeColor : palette.groupEdgeColor
          }
          if (link.kind === 'seq') {
            if (isHighlighted || layoutModeRef.current === 'timeline' || isEventsOnlyOverview()) {
              return palette.seqEdgeColor
            }
            return palette.whisperEdgeColor
          }
          if (link.kind === 'arc') {
            return palette.arcEdgeColor
          }
          return isHighlighted ? palette.activeEdgeColor : palette.defaultEdgeColor
        })
        .linkLineDash((link) => {
          if (link.kind === 'fam') return [4, 2.5]
          if (link.kind === 'bio') return [2, 2.5]
          if (link.kind === 'arc') return [5, 3]
          return null
        })
        .linkDirectionalParticles(0)
        .linkDirectionalParticleSpeed(0.006)
        .linkDirectionalParticleWidth(2.6)
        .linkDirectionalParticleColor((link) => {
          const palette = paletteRef.current
          if (highlightedPathRef.current) return palette.pathEdgeColor
          if (link.kind === 'fam') return palette.nodeColors.person
          if (link.kind === 'bio' || link.kind === 'loc') return palette.nodeColors.location
          if (link.kind === 'seq' || link.kind === 'arc') return palette.nodeColors.event
          if (link.kind === 'gm' || link.kind === 'eg') return palette.nodeColors.group
          const sel = selectedNodeIdRef.current
          const s = getEdgeEndpointId(link.source)
          const t = getEdgeEndpointId(link.target)
          const otherId = s === sel ? t : s
          const other = graphRef.current.nodeById.get(otherId)
          return other ? palette.nodeColors[other.type] : palette.primary
        })
        .nodeCanvasObject((node, ctx, globalScale) => {
          if (typeof node.x !== 'number' || typeof node.y !== 'number') return
          const palette = paletteRef.current
          const path = highlightedPathRef.current
          const focusId = getActiveFocusId()
          const isSelected = selectedNodeIdRef.current === node.id
          const isHovered = hoveredNodeIdRef.current === node.id
          const isInPath = Boolean(path?.nodeIdSet.has(node.id))
          const isConnected = path
            ? isInPath
            : !focusId || isNeighborOf(focusId, node.id)
          const twoHopMode = isTwoHopIsolated()
          const isSecondHopNode = twoHopMode && !isConnected
          const hoveredId = hoveredNodeIdRef.current
          const isHoveredBranchNode =
            isSecondHopNode &&
            Boolean(hoveredId && hoveredId !== selectedNodeIdRef.current) &&
            isNeighborOf(hoveredId!, node.id)

          const color = palette.nodeColors[node.type]
          const baseRadius = isInPath ? Math.max(node.radius, 6.2) : node.radius
          const r =
            isSecondHopNode && !isHovered
              ? baseRadius * (isHoveredBranchNode ? 0.94 : 0.86)
              : baseRadius

          // Defer selected & hovered nodes + their labels to `onRenderFramePost` so they
          // always render strictly above every other node and label on the canvas.
          if (isHovered) {
            deferredHoveredNode = {
              node,
              x: node.x,
              y: node.y,
              r,
              color,
              isSelected,
              isHovered: true,
              isInPath,
            }
            return
          }
          if (isSelected) {
            deferredSelectedNode = {
              node,
              x: node.x,
              y: node.y,
              r,
              color,
              isSelected: true,
              isHovered: false,
              isInPath,
            }
            return
          }

          const nodeAlpha = isConnected
            ? 1
            : isHoveredBranchNode
              ? 0.94
              : isSecondHopNode
                ? 0.62
                : 0.12

          ctx.save()
          ctx.globalAlpha = nodeAlpha

          // Outer glow ring on traced-path nodes
          if (isInPath) {
            drawNodeShape(
              ctx,
              node.type,
              node.x,
              node.y,
              r + 3.4 / Math.sqrt(Math.max(0.5, globalScale)),
            )
            ctx.fillStyle = palette.pathEdgeColor
            ctx.globalAlpha = 0.26
            ctx.fill()
            ctx.globalAlpha = 1
          }

          drawNodeShape(ctx, node.type, node.x, node.y, r)
          ctx.fillStyle = color
          ctx.fill()

          ctx.lineWidth =
            (isInPath ? 2 : isSecondHopNode ? 0.95 : 1.15) /
            Math.sqrt(Math.max(0.6, globalScale))
          ctx.strokeStyle = isInPath ? palette.foreground : palette.surface
          ctx.stroke()

          // Level-of-detail text labels (deferred to `onRenderFramePost` so labels always sit above nodes)
          let showLabel = false
          let pillLabel = false
          let mutedSecondHopLabel = false

          if (isInPath) {
            showLabel = true
            pillLabel = true
          } else if (path) {
            showLabel = false
          } else if (selectedNodeIdRef.current) {
            if (isConnected) {
              const neighborCount =
                graphRef.current.adjacency.get(selectedNodeIdRef.current)?.size ?? 0
              if (
                neighborCount <= 18 ||
                topNeighborsOfFocusRef.current.has(node.id) ||
                globalScale >= 2.1
              ) {
                showLabel = true
                pillLabel = neighborCount <= 22 || globalScale >= 1.5
              }
            } else if (isHoveredBranchNode) {
              showLabel = true
              pillLabel = false
            } else if (isSecondHopNode) {
              const totalVisible = graphRef.current.nodes.length
              if (
                globalScale >= 1.65 ||
                (globalScale >= 1.15 && (node.degree >= 8 || totalVisible <= 45))
              ) {
                showLabel = true
                pillLabel = false
                mutedSecondHopLabel = true
              }
            }
          } else if (hoveredNodeIdRef.current) {
            if (isConnected && (node.degree >= 2 || globalScale >= 1.4)) {
              showLabel = true
              pillLabel = true
            }
          } else {
            const totalVisible = graphRef.current.nodes.length
            if (totalVisible <= 45) {
              showLabel = globalScale >= 0.65 || node.degree >= 3
            } else if (globalScale >= 2.2) {
              showLabel = true
            } else if (globalScale >= 1.35) {
              showLabel = node.degree >= 6 || node.refs >= 40
            } else if (globalScale >= 0.8) {
              showLabel = node.degree >= 12 || node.refs >= 90
            } else {
              showLabel = node.degree >= 22
            }
          }

          if (showLabel) {
            const labelItem: DeferredLabel = {
              node,
              x: node.x,
              y: node.y,
              r,
              alpha: nodeAlpha,
              color,
              isSelected: false,
              isHovered: false,
              isInPath,
              pillLabel,
              mutedSecondHopLabel,
            }
            if (isInPath || pillLabel || isHoveredBranchNode) {
              focusLabels.push(labelItem)
            } else {
              baseLabels.push(labelItem)
            }
          }

          ctx.restore()
        })
        .onRenderFramePost((ctx, globalScale) => {
          const palette = paletteRef.current
          for (let i = 0; i < baseLabels.length; i++) {
            drawDeferredLabel(ctx, baseLabels[i]!, globalScale, palette)
          }
          for (let i = 0; i < focusLabels.length; i++) {
            drawDeferredLabel(ctx, focusLabels[i]!, globalScale, palette)
          }
          if (deferredSelectedNode) {
            drawHeroNode(ctx, deferredSelectedNode, globalScale, palette)
          }
          if (deferredHoveredNode) {
            drawHeroNode(ctx, deferredHoveredNode, globalScale, palette)
          }
          baseLabels.length = 0
          focusLabels.length = 0
          deferredSelectedNode = null
          deferredHoveredNode = null
        })
        .onZoomEnd(() => {
          const vp = readCurrentViewport()
          if (vp) onViewportChangeRef.current?.(vp)
        })
        .onEngineStop(() => {
          if (layoutModeRef.current === 'web') {
            const savedPositions = getSavedGraphNodePositions()
            for (const n of fg.graphData().nodes) {
              if (typeof n.x === 'number' && typeof n.y === 'number') {
                savedPositions.set(n.id, { x: n.x, y: n.y })
              }
            }
          }
          if (pendingFitRef.current) {
            pendingFitRef.current = false
            fg.zoomToFit(420, 48)
          }
        })

      // Mathematical coordinate-space hit-testing (immune to shadow-canvas color checksum failures,
      // Display P3 / anti-aliasing / canvas fingerprinting noise, and 800ms hover throttling).
      const findNodeAtClientPoint = (
        clientX: number,
        clientY: number,
        isTouch = false,
      ): VisibleGraphNode | null => {
        const rect = container.getBoundingClientRect()
        const sx = clientX - rect.left
        const sy = clientY - rect.top
        if (sx < 0 || sy < 0 || sx > rect.width || sy > rect.height) return null

        const { x: gx, y: gy } = fg.screen2GraphCoords(sx, sy)
        const scale = Math.max(0.2, fg.zoom())
        const minScreenHitPx = isTouch ? 22 : 11
        const minGraphHit = minScreenHitPx / scale
        const nodes = fg.graphData().nodes

        let bestExact: VisibleGraphNode | null = null
        let bestExactDist = Infinity
        let bestNear: VisibleGraphNode | null = null
        let bestNearDist = Infinity

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i]!
          if (typeof n.x !== 'number' || typeof n.y !== 'number') continue
          const dx = gx - n.x
          const dy = gy - n.y
          const dist = Math.hypot(dx, dy)
          const visualR = n.radius + (isTouch ? 4.5 : 1.8) / Math.sqrt(scale)
          if (dist <= visualR && dist < bestExactDist) {
            bestExactDist = dist
            bestExact = n
          }
          const nearR = Math.max(n.radius + (isTouch ? 6 : 3), minGraphHit)
          if (dist <= nearR && dist < bestNearDist) {
            bestNearDist = dist
            bestNear = n
          }
        }
        return bestExact ?? bestNear
      }

      let activePointerId: number | null = null
      let pressedNode: VisibleGraphNode | null = null
      let downClientX = 0
      let downClientY = 0
      let didDragNode = false
      let didPanCanvas = false
      let reheatedForDrag = false

      const finishPointerGesture = (shouldHandleClick: boolean, clientX: number, clientY: number) => {
        const node = pressedNode
        const dragged = didDragNode
        const panned = didPanCanvas

        activePointerId = null
        pressedNode = null
        didDragNode = false
        didPanCanvas = false
        reheatedForDrag = false
        fg.enablePanInteraction(true)

        if (node && dragged) {
          node.fx = undefined
          node.fy = undefined
          if (layoutModeRef.current === 'web' && typeof node.x === 'number' && typeof node.y === 'number') {
            getSavedGraphNodePositions().set(node.id, { x: node.x, y: node.y })
          }
          container.style.cursor = 'pointer'
          return
        }

        if (!shouldHandleClick) return

        const clickMoveDist = Math.hypot(clientX - downClientX, clientY - downClientY)
        if (node && clickMoveDist <= 6) {
          pendingFitRef.current = false
          selectedNodeIdRef.current = node.id
          syncActiveParticles(fg, node.id, highlightedPathRef.current)
          onSelectRef.current(node.id)
          flyToNode(node.id, 380, 1.8, 2.1)
        } else if (!node && !panned && clickMoveDist <= 6) {
          pendingFitRef.current = false
          selectedNodeIdRef.current = null
          syncActiveParticles(fg, null, highlightedPathRef.current)
          onSelectRef.current(null)
        }
      }

      const handlePointerDown = (e: PointerEvent) => {
        pendingFitRef.current = false
        if (e.button !== 0) return

        // Multi-touch (e.g. pinch zoom): abort any single-finger node drag and let d3-zoom pan/zoom
        if (!e.isPrimary || activePointerId !== null) {
          if (pressedNode && didDragNode) {
            pressedNode.fx = undefined
            pressedNode.fy = undefined
          }
          activePointerId = null
          pressedNode = null
          didDragNode = false
          didPanCanvas = true
          fg.enablePanInteraction(true)
          return
        }

        activePointerId = e.pointerId
        downClientX = e.clientX
        downClientY = e.clientY
        didDragNode = false
        didPanCanvas = false
        reheatedForDrag = false

        const hit = findNodeAtClientPoint(e.clientX, e.clientY, e.pointerType === 'touch')
        pressedNode = hit
        if (hit) {
          fg.enablePanInteraction(false)
        }
      }

      const handlePointerMove = (e: PointerEvent) => {
        if (activePointerId !== null && e.pointerId === activePointerId) {
          const moved = Math.hypot(e.clientX - downClientX, e.clientY - downClientY)
          if (pressedNode) {
            if (moved > 4) {
              didDragNode = true
              const rect = container.getBoundingClientRect()
              const { x: gx, y: gy } = fg.screen2GraphCoords(
                e.clientX - rect.left,
                e.clientY - rect.top,
              )
              pressedNode.x = gx
              pressedNode.y = gy
              pressedNode.fx = gx
              pressedNode.fy = gy
              if (layoutModeRef.current === 'web') {
                getSavedGraphNodePositions().set(pressedNode.id, { x: gx, y: gy })
              }
              if (!reheatedForDrag) {
                reheatedForDrag = true
                fg.d3ReheatSimulation()
              }
              container.style.cursor = 'grabbing'
              requestRedraw(fg)
            }
          } else if (moved > 5) {
            didPanCanvas = true
            container.style.cursor = 'grabbing'
          }
          return
        }

        // Hover hit-testing when no button is pressed
        if (e.pointerType !== 'touch') {
          const hit = findNodeAtClientPoint(e.clientX, e.clientY, e.pointerType === 'touch')
          const nextId = hit?.id ?? null
          if (hoveredNodeIdRef.current !== nextId) {
            hoveredNodeIdRef.current = nextId
            onHoverRef.current?.(nextId)
            requestRedraw(fg)
          }
          container.style.cursor = hit ? 'pointer' : 'grab'
        }
      }

      const handlePointerUp = (e: PointerEvent) => {
        if (activePointerId === null || e.pointerId !== activePointerId) return
        finishPointerGesture(true, e.clientX, e.clientY)
      }

      const handlePointerCancel = (e: PointerEvent) => {
        if (activePointerId === null || e.pointerId !== activePointerId) return
        finishPointerGesture(false, e.clientX, e.clientY)
      }

      const handlePointerLeave = () => {
        if (activePointerId === null && hoveredNodeIdRef.current !== null) {
          hoveredNodeIdRef.current = null
          onHoverRef.current?.(null)
          requestRedraw(fg)
        }
      }

      const handleWheel = () => {
        pendingFitRef.current = false
      }

      container.addEventListener('pointerdown', handlePointerDown, { capture: true })
      window.addEventListener('pointermove', handlePointerMove, { passive: true })
      window.addEventListener('pointerup', handlePointerUp, { passive: true })
      window.addEventListener('pointercancel', handlePointerCancel, { passive: true })
      container.addEventListener('pointerleave', handlePointerLeave, { passive: true })
      container.addEventListener('wheel', handleWheel, { passive: true })

      // Match container size via ResizeObserver
      const updateSize = () => {
        const rect = container.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          fg.width(Math.floor(rect.width))
          fg.height(Math.floor(rect.height))
        }
      }
      updateSize()
      const ro = new ResizeObserver(updateSize)
      ro.observe(container)

      // Live-sync theme palette changes across all 5 Devo themes + light/dark mode
      const mo = new MutationObserver(() => {
        paletteRef.current = readCanvasPalette()
        requestRedraw(fg)
      })
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-color-theme'],
      })

      return () => {
        if (layoutModeRef.current === 'web') {
          const savedPositions = getSavedGraphNodePositions()
          for (const n of fg.graphData().nodes) {
            if (typeof n.x === 'number' && typeof n.y === 'number') {
              savedPositions.set(n.id, { x: n.x, y: n.y })
            }
          }
        }
        container.removeEventListener('pointerdown', handlePointerDown, { capture: true })
        window.removeEventListener('pointermove', handlePointerMove)
        window.removeEventListener('pointerup', handlePointerUp)
        window.removeEventListener('pointercancel', handlePointerCancel)
        container.removeEventListener('pointerleave', handlePointerLeave)
        container.removeEventListener('wheel', handleWheel)
        ro.disconnect()
        mo.disconnect()
        fg._destructor()
        fgRef.current = null
      }
    }, [])

    // Update graph data & configure layout forces whenever graph or layoutMode changes
    useEffect(() => {
      const fg = fgRef.current
      if (!fg) return

      const layoutChanged = prevLayoutModeRef.current !== layoutMode
      prevLayoutModeRef.current = layoutMode

      const savedPositions = getSavedGraphNodePositions()
      let reusedCount = 0

      const positionedNodes: VisibleGraphNode[] = graph.nodes.map((n, idx) => {
        if (layoutMode === 'timeline') {
          const spreadY = ((idx % 19) - 9) * 24
          return { ...n, x: n.timelineX, y: spreadY, fx: undefined, fy: undefined }
        }

        // Standard Web constellation mode
        const prev = savedPositions.get(n.id)
        if (prev) {
          reusedCount += 1
          return { ...n, x: prev.x, y: prev.y, fx: undefined, fy: undefined }
        }
        return { ...n, fx: undefined, fy: undefined }
      })

      const clonedLinks: VisibleGraphEdge[] = graph.links.map((l) => ({
        ...l,
        source: getEdgeEndpointId(l.source),
        target: getEdgeEndpointId(l.target),
      }))

      const nodeCount = positionedNodes.length
      const mostlyRestoredWeb =
        layoutMode === 'web' && !layoutChanged && nodeCount > 0 && reusedCount >= nodeCount * 0.85

      fg.warmupTicks(mostlyRestoredWeb ? 0 : 80)
      fg.cooldownTicks(mostlyRestoredWeb ? 28 : 130)

      const chargeForce = fg.d3Force('charge') as
        | { strength?: (s: number) => unknown; distanceMax?: (d: number) => unknown }
        | undefined
      const linkForce = fg.d3Force('link') as
        | {
            distance?: (fn: (l: VisibleGraphEdge) => number) => unknown
            strength?: (fn: (l: VisibleGraphEdge) => number) => unknown
          }
        | undefined

      const degreeById = new Map(positionedNodes.map((n) => [n.id, Math.max(1, n.degree)]))

      if (layoutMode === 'timeline') {
        chargeForce?.strength?.(-62)
        chargeForce?.distanceMax?.(190)
        linkForce?.distance?.((l) => (l.kind === 'seq' || l.kind === 'arc' ? 28 : 38))
        linkForce?.strength?.((l) => (l.kind === 'seq' || l.kind === 'arc' ? 0.35 : 0.12))
        fg.d3Force(
          'collide',
          forceCollide<VisibleGraphNode>((n) => n.radius + 7.5).iterations(2),
        )
        fg.d3Force('x', forceX<VisibleGraphNode>((n) => n.timelineX).strength(0.68))
        fg.d3Force('y', forceY(0).strength(0.11))
      } else {
        const isSmallGraph = nodeCount <= 55
        const isMediumGraph = nodeCount <= 180
        const chargeStrength = isSmallGraph ? -180 : isMediumGraph ? -115 : -85
        const chargeDistMax = isSmallGraph ? 320 : isMediumGraph ? 280 : 260
        const baseLinkDist = isSmallGraph ? 56 : isMediumGraph ? 42 : 36

        chargeForce?.strength?.(chargeStrength)
        chargeForce?.distanceMax?.(chargeDistMax)
        linkForce?.distance?.((l) =>
          l.kind === 'fam'
            ? baseLinkDist * 0.85
            : l.kind === 'seq' || l.kind === 'arc'
              ? baseLinkDist * 1.1
              : baseLinkDist,
        )
        linkForce?.strength?.((l) => {
          const degA = degreeById.get(getEdgeEndpointId(l.source)) ?? 1
          const degB = degreeById.get(getEdgeEndpointId(l.target)) ?? 1
          const normalized = 1 / Math.sqrt(Math.max(1, Math.min(degA, degB)))
          return l.kind === 'seq' || l.kind === 'arc' ? normalized * 0.35 : normalized * 0.7
        })
        fg.d3Force(
          'collide',
          forceCollide<VisibleGraphNode>((n) => n.radius + (isSmallGraph ? 11 : 9)).iterations(2),
        )
        // Light core gravity keeps clusters airy & readable while gently tucking tiny islands nearby
        fg.d3Force(
          'x',
          forceX<VisibleGraphNode>(0).strength((n) =>
            isSmallGraph ? 0.04 : n.degree <= 2 ? 0.095 : 0.05,
          ),
        )
        fg.d3Force(
          'y',
          forceY<VisibleGraphNode>(0).strength((n) =>
            isSmallGraph ? 0.04 : n.degree <= 2 ? 0.095 : 0.05,
          ),
        )
      }

      const viewportToRestore = initialViewportRef.current
      if (viewportToRestore && !layoutChanged) {
        initialViewportRef.current = null
        pendingFitRef.current = false
        fg.graphData({ nodes: positionedNodes, links: clonedLinks })
        syncActiveParticles(fg, selectedNodeIdRef.current, highlightedPathRef.current)
        fg.zoom(viewportToRestore.zoom, 0)
        fg.centerAt(viewportToRestore.x, viewportToRestore.y, 0)
        const rafId = window.requestAnimationFrame(() => {
          if (fgRef.current !== fg) return
          fg.zoom(viewportToRestore.zoom, 0)
          fg.centerAt(viewportToRestore.x, viewportToRestore.y, 0)
        })
        return () => window.cancelAnimationFrame(rafId)
      }

      pendingFitRef.current = true
      fg.graphData({ nodes: positionedNodes, links: clonedLinks })
      syncActiveParticles(fg, selectedNodeIdRef.current, highlightedPathRef.current)
    }, [graph, layoutMode])

    return (
      <div
        ref={containerRef}
        className={className}
        style={{ touchAction: 'none' }}
        aria-label="Interactive Bible Graph visualization"
      />
    )
  },
)

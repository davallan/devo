import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'

export type GraphNodeType = 'person' | 'event' | 'location' | 'group'

export type GraphLayoutMode = 'web' | 'timeline'

export type RawGraphEdgeKind =
  | 'ep'
  | 'el'
  | 'eg'
  | 'gm'
  | 'fam'
  | 'seq'
  | 'arc'
  | 'bio'
  | 'loc'

export type VisibleGraphEdgeKind =
  | RawGraphEdgeKind
  | 'projected-pl'
  | 'projected-pp'
  | 'projected-ll'

export interface RawBibleGraphNode {
  id: string
  type: GraphNodeType
  name: string
  era: Exclude<BiblicalEraId, 'all'>
  refs: number
  year?: number
  sub?: string
  lat?: number
  lng?: number
  books?: string[]
}

export interface RawBibleGraphEdge {
  s: string
  t: string
  k: RawGraphEdgeKind
  l?: string
}

export interface RawBibleGraphDataset {
  version: number
  generatedAt: string
  nodes: RawBibleGraphNode[]
  edges: RawBibleGraphEdge[]
}

export interface VisibleGraphNode extends RawBibleGraphNode {
  /** Number of edges connected to this node in the currently visible graph. */
  degree: number
  /** Number of edges connected to this node across the entire dataset. */
  totalDegree: number
  /** Visual radius in canvas coordinates. */
  radius: number
  /** Precomputed chronological X in canvas coordinates. */
  timelineX: number
  x?: number
  y?: number
  vx?: number
  vy?: number
  fx?: number
  fy?: number
}

export interface VisibleGraphEdge {
  id: string
  source: string | VisibleGraphNode
  target: string | VisibleGraphNode
  kind: VisibleGraphEdgeKind
  weight: number
  label?: string
  directed?: boolean
}

export interface NodeTypeVisibility {
  person: boolean
  event: boolean
  location: boolean
  group: boolean
}

export interface GraphScopeFilter {
  testament?: 'OT' | 'NT'
  book?: string
}

export interface ProjectedBibleGraph {
  nodes: VisibleGraphNode[]
  links: VisibleGraphEdge[]
  adjacency: Map<string, Set<string>>
  nodeById: Map<string, VisibleGraphNode>
  countsByType: Record<GraphNodeType, number>
  edgeModeNote: string | null
}

export interface NodeNeighborSummary {
  node: RawBibleGraphNode
  kind: RawGraphEdgeKind
  detailLabel?: string
}

export interface NodeNeighborhood {
  previousEvents: NodeNeighborSummary[]
  nextEvents: NodeNeighborSummary[]
  storyArcParents: NodeNeighborSummary[]
  storyArcChildren: NodeNeighborSummary[]
  family: NodeNeighborSummary[]
  biographical: NodeNeighborSummary[]
  placeHierarchy: NodeNeighborSummary[]
  groups: NodeNeighborSummary[]
  people: NodeNeighborSummary[]
  events: NodeNeighborSummary[]
  locations: NodeNeighborSummary[]
}

export interface ConnectionPathStep {
  fromNode: RawBibleGraphNode
  toNode: RawBibleGraphNode
  edgeKind: RawGraphEdgeKind
  edgeLabel?: string
  phrase: string
}

export interface ConnectionPathResult {
  nodeIds: string[]
  nodeIdSet: Set<string>
  edgePairKeys: Set<string>
  steps: ConnectionPathStep[]
}

export const BIBLE_GRAPH_MAP_QUERY_KEY = ['bible-graph-map-dataset', 'v2'] as const

const BIBLE_GRAPH_DATASET_URL = '/graph/bible-graph-v2.json'

/** Loads the enriched v2 Bible Graph Explorer dataset (`public/graph/bible-graph-v2.json`). */
export async function fetchBibleGraphMapDataset(): Promise<RawBibleGraphDataset> {
  const res = await fetch(BIBLE_GRAPH_DATASET_URL)
  if (!res.ok) {
    throw new Error(`Could not load Bible Graph dataset (${res.status}).`)
  }
  return (await res.json()) as RawBibleGraphDataset
}

/** Resolves the string node ID from either a raw string or a hydrated force-graph node reference. */
export function getEdgeEndpointId(endpoint: string | VisibleGraphNode): string {
  return typeof endpoint === 'string' ? endpoint : endpoint.id
}

export function getUndirectedPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export const TIMELINE_ERA_BANDS: ReadonlyArray<{
  id: Exclude<BiblicalEraId, 'all'>
  label: string
  shortLabel: string
  rangeLabel: string
  xStart: number
  xEnd: number
  xCenter: number
}> = BIBLICAL_ERAS.map((era, idx) => {
  const totalWidth = 1120
  const bandWidth = totalWidth / BIBLICAL_ERAS.length
  const xStart = -totalWidth / 2 + idx * bandWidth
  const xEnd = xStart + bandWidth
  return {
    id: era.id,
    label: era.label,
    shortLabel: era.shortLabel,
    rangeLabel: era.rangeLabel,
    xStart,
    xEnd,
    xCenter: xStart + bandWidth / 2,
  }
})

const ERA_BAND_BY_ID = new Map(TIMELINE_ERA_BANDS.map((b) => [b.id, b]))

const ERA_YEAR_BOUNDS: Record<Exclude<BiblicalEraId, 'all'>, [number, number]> = {
  patriarchs: [-4004, -1500],
  exodus: [-1499, -1380],
  judges: [-1379, -1055],
  'united-kingdom': [-1054, -974],
  'divided-kingdom': [-973, -586],
  'exile-return': [-585, -10],
  'life-of-jesus': [-9, 30],
  'early-church': [31, 100],
}

/** Maps a node cleanly to an X coordinate inside its Biblical Era's horizontal band. */
export function projectTimelineX(node: RawBibleGraphNode): number {
  const band = ERA_BAND_BY_ID.get(node.era) ?? TIMELINE_ERA_BANDS[0]!
  if (typeof node.year === 'number' && Number.isFinite(node.year)) {
    const [minY, maxY] = ERA_YEAR_BOUNDS[node.era]
    const span = Math.max(1, maxY - minY)
    const t = Math.max(0.08, Math.min(0.92, (node.year - minY) / span))
    return Number((band.xStart + t * (band.xEnd - band.xStart)).toFixed(1))
  }
  return band.xCenter
}

function computeNodeRadius(type: GraphNodeType, degree: number, refs: number): number {
  const weight = degree * 1.2 + Math.log2(refs + 1) * 0.65
  const base =
    type === 'person' ? 4.2 : type === 'group' ? 4.6 : type === 'location' ? 4.0 : 3.3
  const scaled = base + Math.min(10.5, Math.sqrt(Math.max(0, weight)) * 1.45)
  return Number(scaled.toFixed(2))
}

function matchesScope(node: RawBibleGraphNode, scope?: GraphScopeFilter): boolean {
  if (!scope || (!scope.book && !scope.testament)) return true
  const books = node.books
  if (!books || books.length === 0) return false
  if (scope.book) {
    return books.includes(scope.book)
  }
  if (scope.testament) {
    return books.some((code) => getBibleBook(code)?.testament === scope.testament)
  }
  return true
}

/**
 * Builds the visible force-graph nodes and links for the selected node-type toggles,
 * era filter, book/testament scope, and optional 1-hop or 2-hop neighborhood isolation.
 */
export function buildVisibleBibleGraph(
  dataset: RawBibleGraphDataset,
  options: {
    visibility: NodeTypeVisibility
    selectedEra: BiblicalEraId
    scope?: GraphScopeFilter
    isolateNodeId?: string | null
    isolateDepth?: 1 | 2
    forceIncludeNodeIds?: ReadonlySet<string> | null
  },
): ProjectedBibleGraph {
  const {
    visibility,
    selectedEra,
    scope,
    isolateNodeId,
    isolateDepth = 1,
    forceIncludeNodeIds,
  } = options

  const rawNodeById = new Map<string, RawBibleGraphNode>()
  const totalDegree = new Map<string, number>()

  for (const n of dataset.nodes) {
    rawNodeById.set(n.id, n)
    totalDegree.set(n.id, 0)
  }
  for (const e of dataset.edges) {
    totalDegree.set(e.s, (totalDegree.get(e.s) ?? 0) + 1)
    totalDegree.set(e.t, (totalDegree.get(e.t) ?? 0) + 1)
  }

  const hasScopeFilter = Boolean(scope?.book || scope?.testament)

  // Determine which nodes/events match the Era & Bible Book/Testament filters
  const activeEventIds = new Set<string>()
  const allowedNodeIds = new Set<string>()

  if (selectedEra === 'all' && !hasScopeFilter) {
    for (const n of dataset.nodes) {
      allowedNodeIds.add(n.id)
      if (n.type === 'event') activeEventIds.add(n.id)
    }
  } else {
    for (const n of dataset.nodes) {
      const eraOk = selectedEra === 'all' || n.era === selectedEra
      const scopeOk = matchesScope(n, scope)
      if (eraOk && scopeOk) {
        allowedNodeIds.add(n.id)
        if (n.type === 'event') activeEventIds.add(n.id)
      }
    }
    // Pull in participants, locations, and groups connected to active events in this filter
    for (const e of dataset.edges) {
      if ((e.k === 'ep' || e.k === 'el' || e.k === 'eg') && activeEventIds.has(e.s)) {
        allowedNodeIds.add(e.t)
      }
    }
  }

  // Build visible node candidates by type + filter
  const visibleNodeIdSet = new Set<string>()
  for (const n of dataset.nodes) {
    if (forceIncludeNodeIds?.has(n.id)) {
      visibleNodeIdSet.add(n.id)
      continue
    }
    if (!visibility[n.type]) continue
    if (!allowedNodeIds.has(n.id)) continue
    visibleNodeIdSet.add(n.id)
  }

  // Group people & locations per active event for smart projections when Events is toggled off
  const eventPeople = new Map<string, string[]>()
  const eventLocations = new Map<string, string[]>()
  for (const e of dataset.edges) {
    if (!activeEventIds.has(e.s)) continue
    if (e.k === 'ep') {
      const list = eventPeople.get(e.s)
      if (list) list.push(e.t)
      else eventPeople.set(e.s, [e.t])
    } else if (e.k === 'el') {
      const list = eventLocations.get(e.s)
      if (list) list.push(e.t)
      else eventLocations.set(e.s, [e.t])
    }
  }

  const edgeMap = new Map<string, VisibleGraphEdge>()
  const addLink = (
    source: string,
    target: string,
    kind: VisibleGraphEdgeKind,
    weight = 1,
    label?: string,
    directed = false,
  ) => {
    if (source === target) return
    if (!visibleNodeIdSet.has(source) || !visibleNodeIdSet.has(target)) return
    const key = directed
      ? `${kind}:${source}->${target}`
      : `${kind}:${getUndirectedPairKey(source, target)}`
    const existing = edgeMap.get(key)
    if (existing) {
      existing.weight += weight
      return
    }
    edgeMap.set(key, {
      id: key,
      source: directed ? source : source < target ? source : target,
      target: directed ? target : source < target ? target : source,
      kind,
      weight,
      label,
      directed,
    })
  }

  // Always add direct curated edges whose endpoints are visible
  for (const e of dataset.edges) {
    if (e.k === 'ep' || e.k === 'el' || e.k === 'eg') {
      if (!activeEventIds.has(e.s) && !forceIncludeNodeIds?.has(e.s)) continue
      addLink(e.s, e.t, e.k, 1, e.l)
    } else if (e.k === 'seq' || e.k === 'arc') {
      addLink(e.s, e.t, e.k, 1.2, e.l, true)
    } else if (e.k === 'fam') {
      addLink(e.s, e.t, 'fam', 1.6, e.l)
    } else if (e.k === 'bio') {
      addLink(e.s, e.t, 'bio', 1.4, e.l, true)
    } else if (e.k === 'gm') {
      addLink(e.s, e.t, 'gm', 1.2, e.l)
    } else if (e.k === 'loc') {
      addLink(e.s, e.t, 'loc', 1.3, e.l, true)
    }
  }

  let edgeModeNote: string | null = null

  // Smart projections when Events are toggled off
  if (!visibility.event) {
    if (visibility.person && visibility.location) {
      edgeModeNote = 'Direct birth/death links + shared-event connections'
      for (const evId of activeEventIds) {
        const people = eventPeople.get(evId)
        const locs = eventLocations.get(evId)
        if (!people || !locs) continue
        for (const pId of people) {
          for (const lId of locs) {
            addLink(pId, lId, 'projected-pl', 1)
          }
        }
      }
    } else if (visibility.person && !visibility.location) {
      edgeModeNote = visibility.group
        ? 'Family bonds, group memberships & shared events'
        : 'Family bonds (parent, spouse, sibling) & shared events'
      for (const evId of activeEventIds) {
        const people = eventPeople.get(evId)
        if (!people || people.length < 2) continue
        for (let i = 0; i < people.length; i++) {
          for (let j = i + 1; j < people.length; j++) {
            addLink(people[i]!, people[j]!, 'projected-pp', 1)
          }
        }
      }
    } else if (!visibility.person && visibility.location) {
      edgeModeNote = 'Place hierarchies & biblical journey routes'
      for (const evId of activeEventIds) {
        const locs = eventLocations.get(evId)
        if (!locs || locs.length < 2) continue
        for (let i = 0; i < locs.length; i++) {
          for (let j = i + 1; j < locs.length; j++) {
            addLink(locs[i]!, locs[j]!, 'projected-ll', 1)
          }
        }
      }
      const personStops = new Map<string, Array<{ year: number; locId: string }>>()
      for (const evId of activeEventIds) {
        const ev = rawNodeById.get(evId)
        const year = ev?.year ?? 0
        const people = eventPeople.get(evId)
        const locs = eventLocations.get(evId)
        if (!people || !locs || locs.length === 0) continue
        const primaryLoc = locs[0]!
        for (const pId of people) {
          const list = personStops.get(pId)
          if (list) list.push({ year, locId: primaryLoc })
          else personStops.set(pId, [{ year, locId: primaryLoc }])
        }
      }
      for (const stops of personStops.values()) {
        if (stops.length < 2) continue
        stops.sort((a, b) => a.year - b.year)
        for (let i = 0; i < stops.length - 1; i++) {
          const from = stops[i]!.locId
          const to = stops[i + 1]!.locId
          if (from !== to) addLink(from, to, 'projected-ll', 1)
        }
      }
    }
  } else if (!visibility.person && !visibility.location && !visibility.group) {
    edgeModeNote = 'Curated narrative chains & story arcs'
  }

  let links = Array.from(edgeMap.values())

  // Optional 1-hop or 2-hop neighborhood isolation
  let finalNodeIdSet = visibleNodeIdSet
  if (isolateNodeId && visibleNodeIdSet.has(isolateNodeId)) {
    const tempAdj = new Map<string, Set<string>>()
    for (const link of links) {
      const s = getEdgeEndpointId(link.source)
      const t = getEdgeEndpointId(link.target)
      if (!tempAdj.has(s)) tempAdj.set(s, new Set())
      if (!tempAdj.has(t)) tempAdj.set(t, new Set())
      tempAdj.get(s)!.add(t)
      tempAdj.get(t)!.add(s)
    }

    const allowed = new Set<string>([isolateNodeId])
    let frontier = new Set<string>([isolateNodeId])
    for (let step = 0; step < isolateDepth; step++) {
      const nextFrontier = new Set<string>()
      for (const id of frontier) {
        for (const neighbor of tempAdj.get(id) ?? []) {
          if (!allowed.has(neighbor)) {
            allowed.add(neighbor)
            nextFrontier.add(neighbor)
          }
        }
      }
      frontier = nextFrontier
    }
    if (forceIncludeNodeIds) {
      for (const id of forceIncludeNodeIds) allowed.add(id)
    }

    finalNodeIdSet = allowed
    links = links.filter(
      (link) =>
        allowed.has(getEdgeEndpointId(link.source)) &&
        allowed.has(getEdgeEndpointId(link.target)),
    )
  }

  const adjacency = new Map<string, Set<string>>()
  const degreeMap = new Map<string, number>()
  for (const id of finalNodeIdSet) {
    adjacency.set(id, new Set())
    degreeMap.set(id, 0)
  }

  for (const link of links) {
    const s = getEdgeEndpointId(link.source)
    const t = getEdgeEndpointId(link.target)
    adjacency.get(s)?.add(t)
    adjacency.get(t)?.add(s)
    degreeMap.set(s, (degreeMap.get(s) ?? 0) + 1)
    degreeMap.set(t, (degreeMap.get(t) ?? 0) + 1)
  }

  const nodes: VisibleGraphNode[] = []
  const nodeById = new Map<string, VisibleGraphNode>()
  const countsByType: Record<GraphNodeType, number> = {
    person: 0,
    event: 0,
    location: 0,
    group: 0,
  }

  for (const id of finalNodeIdSet) {
    const raw = rawNodeById.get(id)
    if (!raw) continue
    const degree = degreeMap.get(id) ?? 0
    const totDeg = totalDegree.get(id) ?? degree

    const visibleNode: VisibleGraphNode = {
      ...raw,
      degree,
      totalDegree: totDeg,
      radius: computeNodeRadius(raw.type, degree, raw.refs),
      timelineX: projectTimelineX(raw),
    }
    nodes.push(visibleNode)
    nodeById.set(id, visibleNode)
    countsByType[raw.type] += 1
  }

  return {
    nodes,
    links,
    adjacency,
    nodeById,
    countsByType,
    edgeModeNote,
  }
}

function describeEdgeStep(from: RawBibleGraphNode, edge: RawBibleGraphEdge): string {
  const forward = edge.s === from.id
  switch (edge.k) {
    case 'fam':
      if (edge.l === 'parent') return forward ? 'parent of' : 'child of'
      if (edge.l === 'spouse') return 'spouse of'
      if (edge.l === 'sibling') return 'sibling of'
      return 'related to'
    case 'seq':
      return forward ? 'followed by' : 'preceded by'
    case 'arc':
      return forward ? 'part of story arc' : 'includes event'
    case 'bio':
      if (edge.l === 'born') return forward ? 'born in' : 'birthplace of'
      if (edge.l === 'died') return forward ? 'died in' : 'place of death of'
      return 'connected to'
    case 'loc':
      return forward ? 'located in' : 'contains'
    case 'gm':
      return from.type === 'person' ? 'member of' : 'includes member'
    case 'eg':
      return from.type === 'event' ? 'involved group' : 'appears in'
    case 'el':
      return from.type === 'event' ? 'took place in' : 'setting of'
    case 'ep':
      return from.type === 'event' ? 'included' : 'participated in'
    default:
      return 'connected to'
  }
}

/**
 * Finds the shortest curated connection path between any two entities in the Bible Graph
 * using Breadth-First Search across all 9 relationship kinds.
 */
export function findShortestConnectionPath(
  dataset: RawBibleGraphDataset,
  startId: string,
  endId: string,
): ConnectionPathResult | null {
  if (!startId || !endId || startId === endId) return null

  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)
  if (!nodeById.has(startId) || !nodeById.has(endId)) return null

  const adj = new Map<string, Array<{ nextId: string; edge: RawBibleGraphEdge }>>()
  for (const e of dataset.edges) {
    if (!adj.has(e.s)) adj.set(e.s, [])
    if (!adj.has(e.t)) adj.set(e.t, [])
    adj.get(e.s)!.push({ nextId: e.t, edge: e })
    adj.get(e.t)!.push({ nextId: e.s, edge: e })
  }

  // Prefer higher-meaning biographical/family/direct links over generic hub edges when equal length
  const edgePriority: Record<RawGraphEdgeKind, number> = {
    fam: 0,
    bio: 1,
    seq: 2,
    arc: 3,
    gm: 4,
    loc: 5,
    ep: 6,
    el: 7,
    eg: 8,
  }
  for (const list of adj.values()) {
    list.sort((a, b) => edgePriority[a.edge.k] - edgePriority[b.edge.k])
  }

  const visited = new Set<string>([startId])
  const parent = new Map<string, { prevId: string; edge: RawBibleGraphEdge }>()
  const queue: string[] = [startId]

  let found = false
  let head = 0
  while (head < queue.length) {
    const current = queue[head++]!
    if (current === endId) {
      found = true
      break
    }
    for (const { nextId, edge } of adj.get(current) ?? []) {
      if (visited.has(nextId)) continue
      visited.add(nextId)
      parent.set(nextId, { prevId: current, edge })
      queue.push(nextId)
    }
  }

  if (!found) return null

  const reversedSteps: ConnectionPathStep[] = []
  const reversedNodeIds: string[] = [endId]
  const edgePairKeys = new Set<string>()

  let cursor = endId
  while (cursor !== startId) {
    const link = parent.get(cursor)
    if (!link) return null
    const fromNode = nodeById.get(link.prevId)!
    const toNode = nodeById.get(cursor)!
    reversedSteps.push({
      fromNode,
      toNode,
      edgeKind: link.edge.k,
      edgeLabel: link.edge.l,
      phrase: describeEdgeStep(fromNode, link.edge),
    })
    edgePairKeys.add(getUndirectedPairKey(fromNode.id, toNode.id))
    reversedNodeIds.push(link.prevId)
    cursor = link.prevId
  }

  const nodeIds = reversedNodeIds.reverse()
  return {
    nodeIds,
    nodeIdSet: new Set(nodeIds),
    edgePairKeys,
    steps: reversedSteps.reverse(),
  }
}

/**
 * Returns a node's full direct neighborhood across the entire dataset (grouped by relationship),
 * used by the Inspector panel so users can explore narrative sequences, story arcs, family,
 * biographical places, groups, and participants even when a layer is toggled off.
 */
export function getFullNodeNeighborhood(
  dataset: RawBibleGraphDataset,
  nodeId: string,
): NodeNeighborhood {
  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  const previousEvents: NodeNeighborSummary[] = []
  const nextEvents: NodeNeighborSummary[] = []
  const storyArcParents: NodeNeighborSummary[] = []
  const storyArcChildren: NodeNeighborSummary[] = []
  const family: NodeNeighborSummary[] = []
  const biographical: NodeNeighborSummary[] = []
  const placeHierarchy: NodeNeighborSummary[] = []
  const groups: NodeNeighborSummary[] = []
  const people: NodeNeighborSummary[] = []
  const events: NodeNeighborSummary[] = []
  const locations: NodeNeighborSummary[] = []

  const seen = new Set<string>()
  for (const e of dataset.edges) {
    if (e.s !== nodeId && e.t !== nodeId) continue
    const isSource = e.s === nodeId
    const otherId = isSource ? e.t : e.s
    const other = nodeById.get(otherId)
    if (!other) continue
    const dedupKey = `${e.k}:${e.l ?? ''}:${isSource ? 'out' : 'in'}:${otherId}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)

    if (e.k === 'seq') {
      if (isSource) nextEvents.push({ node: other, kind: e.k, detailLabel: 'next' })
      else previousEvents.push({ node: other, kind: e.k, detailLabel: 'prev' })
    } else if (e.k === 'arc') {
      if (isSource) storyArcParents.push({ node: other, kind: e.k, detailLabel: 'story arc' })
      else storyArcChildren.push({ node: other, kind: e.k })
    } else if (e.k === 'fam') {
      const label =
        e.l === 'parent' ? (isSource ? 'child' : 'parent') : e.l
      family.push({ node: other, kind: e.k, detailLabel: label })
    } else if (e.k === 'bio') {
      const label =
        e.l === 'born'
          ? isSource
            ? 'born in'
            : 'born here'
          : isSource
            ? 'died in'
            : 'died here'
      biographical.push({ node: other, kind: e.k, detailLabel: label })
    } else if (e.k === 'loc') {
      placeHierarchy.push({
        node: other,
        kind: e.k,
        detailLabel: isSource ? 'in' : 'contains',
      })
    } else if (e.k === 'gm' || e.k === 'eg') {
      if (other.type === 'group') groups.push({ node: other, kind: e.k })
      else if (other.type === 'person') people.push({ node: other, kind: e.k })
      else events.push({ node: other, kind: e.k })
    } else if (other.type === 'person') {
      people.push({ node: other, kind: e.k })
    } else if (other.type === 'location') {
      locations.push({ node: other, kind: e.k })
    } else {
      events.push({ node: other, kind: e.k })
    }
  }

  events.sort((a, b) => (a.node.year ?? 9999) - (b.node.year ?? 9999))
  if (storyArcChildren.length > 1) {
    const orderedIds = new Map(
      orderEventsChronologically(
        storyArcChildren.map((item) => item.node),
        dataset,
      ).map((ev, idx) => [ev.id, idx]),
    )
    storyArcChildren.sort(
      (a, b) => (orderedIds.get(a.node.id) ?? 9999) - (orderedIds.get(b.node.id) ?? 9999),
    )
  }
  people.sort((a, b) => b.node.refs - a.node.refs || a.node.name.localeCompare(b.node.name))
  locations.sort((a, b) => b.node.refs - a.node.refs || a.node.name.localeCompare(b.node.name))
  groups.sort((a, b) => a.node.name.localeCompare(b.node.name))
  family.sort((a, b) => a.node.name.localeCompare(b.node.name))

  return {
    previousEvents,
    nextEvents,
    storyArcParents,
    storyArcChildren,
    family,
    biographical,
    placeHierarchy,
    groups,
    people,
    events,
    locations,
  }
}

export interface BibleStoryArc {
  id: string
  node: RawBibleGraphNode
  name: string
  era: Exclude<BiblicalEraId, 'all'>
  dateLabel?: string
  year: number
  events: RawBibleGraphNode[]
  locationIds: string[]
}

/**
 * Sorts a set of events in curated biblical sequence using internal `seq` predecessor edges
 * (Kahn's topological sort), breaking ties by astronomical year and name.
 */
export function orderEventsChronologically(
  events: readonly RawBibleGraphNode[],
  dataset: RawBibleGraphDataset,
): RawBibleGraphNode[] {
  if (events.length <= 1) return [...events]

  const byId = new Map<string, RawBibleGraphNode>()
  for (const ev of events) byId.set(ev.id, ev)

  const inDegree = new Map<string, number>()
  const nextIds = new Map<string, string[]>()
  for (const ev of events) {
    inDegree.set(ev.id, 0)
    nextIds.set(ev.id, [])
  }

  for (const e of dataset.edges) {
    if (e.k !== 'seq') continue
    if (!byId.has(e.s) || !byId.has(e.t) || e.s === e.t) continue
    nextIds.get(e.s)!.push(e.t)
    inDegree.set(e.t, (inDegree.get(e.t) ?? 0) + 1)
  }

  const cmp = (a: RawBibleGraphNode, b: RawBibleGraphNode) =>
    (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name)

  const ready: RawBibleGraphNode[] = []
  for (const ev of events) {
    if ((inDegree.get(ev.id) ?? 0) === 0) ready.push(ev)
  }
  ready.sort(cmp)

  const ordered: RawBibleGraphNode[] = []
  const visited = new Set<string>()
  while (ready.length > 0) {
    const curr = ready.shift()!
    if (visited.has(curr.id)) continue
    visited.add(curr.id)
    ordered.push(curr)
    for (const nxtId of nextIds.get(curr.id) ?? []) {
      const deg = (inDegree.get(nxtId) ?? 1) - 1
      inDegree.set(nxtId, deg)
      if (deg === 0 && !visited.has(nxtId)) {
        const nxtNode = byId.get(nxtId)
        if (nxtNode) {
          ready.push(nxtNode)
          ready.sort(cmp)
        }
      }
    }
  }

  // Append any remaining nodes in case of a cycle in source metadata
  if (ordered.length < events.length) {
    const remaining = events.filter((ev) => !visited.has(ev.id)).sort(cmp)
    ordered.push(...remaining)
  }
  return ordered
}

/**
 * Extracts curated multi-event Story Arcs (`arc` / `partOf` parent events) from the
 * Theographic graph dataset, ordered chronologically with topologically sequenced events
 * and chronologically ordered geocoded locations.
 */
export function extractStoryArcs(dataset: RawBibleGraphDataset): BibleStoryArc[] {
  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  const childrenByParent = new Map<string, RawBibleGraphNode[]>()
  const eventLocIds = new Map<string, string[]>()

  for (const e of dataset.edges) {
    if (e.k === 'arc') {
      const child = nodeById.get(e.s)
      if (!child) continue
      const list = childrenByParent.get(e.t)
      if (list) list.push(child)
      else childrenByParent.set(e.t, [child])
    } else if (e.k === 'el') {
      const loc = nodeById.get(e.t)
      if (loc && typeof loc.lat === 'number' && typeof loc.lng === 'number') {
        const list = eventLocIds.get(e.s)
        if (list) list.push(loc.id)
        else eventLocIds.set(e.s, [loc.id])
      }
    }
  }

  const arcs: BibleStoryArc[] = []
  for (const [parentId, rawChildren] of childrenByParent.entries()) {
    const parentNode = nodeById.get(parentId)
    if (!parentNode) continue

    const orderedEvents = orderEventsChronologically(rawChildren, dataset)
    const locationIds: string[] = []
    const seenLocs = new Set<string>()
    for (const ev of [parentNode, ...orderedEvents]) {
      for (const locId of eventLocIds.get(ev.id) ?? []) {
        if (!seenLocs.has(locId)) {
          seenLocs.add(locId)
          locationIds.push(locId)
        }
      }
    }

    // Focus on substantive narrative arcs (skip trivial 2-event birth+death stubs)
    if (orderedEvents.length < 3 && locationIds.length < 3) continue

    arcs.push({
      id: parentNode.id,
      node: parentNode,
      name: parentNode.name,
      era: parentNode.era,
      dateLabel: parentNode.sub,
      year: parentNode.year ?? 9999,
      events: orderedEvents,
      locationIds,
    })
  }

  arcs.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name))
  return arcs
}

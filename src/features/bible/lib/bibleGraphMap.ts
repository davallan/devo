import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { BIBLICAL_ERAS, type BiblicalEraId } from '@/features/bible/lib/theographicApi'

export type GraphNodeType = 'person' | 'event' | 'location' | 'group'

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
  /** Canonical alternate names, aliases, and KJV/ESV spellings for search matching. */
  aka?: string[]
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
  parents: NodeNeighborSummary[]
  spouses: NodeNeighborSummary[]
  siblings: NodeNeighborSummary[]
  children: NodeNeighborSummary[]
  biographical: NodeNeighborSummary[]
  placeHierarchy: NodeNeighborSummary[]
  groups: NodeNeighborSummary[]
  people: NodeNeighborSummary[]
  events: NodeNeighborSummary[]
  locations: NodeNeighborSummary[]
}

export interface GraphNodeSearchContext {
  id: string
  type: GraphNodeType
  canonicalName: string
  nameLower: string
  akaLower: string[]
  /** Concise human-readable disambiguator (e.g. `Son of Berechiah · Ezra, Zechariah`). */
  subtitle: string
  /** Pre-lowercased combined text for O(1) multi-token contextual search matching. */
  contextLower: string
  refs: number
}

export type GraphSearchContextIndex = Map<string, GraphNodeSearchContext>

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

export const BIBLE_GRAPH_MAP_QUERY_KEY = ['bible-graph-map-dataset', 'v6'] as const

const BIBLE_GRAPH_DATASET_URL = '/graph/bible-graph-v2.json?v=6'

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
      // Preserve canonical parent -> child directionality for animated particles
      addLink(e.s, e.t, 'fam', 1.6, e.l, e.l === 'parent')
    } else if (e.k === 'bio') {
      addLink(e.s, e.t, 'bio', 1.4, e.l, true)
    } else if (e.k === 'gm') {
      addLink(e.s, e.t, 'gm', 1.2, e.l)
    } else if (e.k === 'loc') {
      addLink(e.s, e.t, 'loc', 1.3, e.l, e.l !== 'same-as')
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
    edgeModeNote = 'Curated narrative sequences'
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
      return forward ? 'part of event' : 'includes event'
    case 'bio':
      if (edge.l === 'born') return forward ? 'born in' : 'birthplace of'
      if (edge.l === 'died') return forward ? 'died in' : 'place of death of'
      return 'connected to'
    case 'loc':
      if (edge.l === 'same-as') return 'same place as'
      return forward ? 'anchored at' : 'anchor site for'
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
 * using Breadth-First Search across relationship kinds.
 *
 * When `visibility` is provided, intermediate nodes are restricted to enabled node types
 * so disabling Groups, Events, or Places prevents tracing through hidden layers (e.g.
 * enabling only People traces pure genealogical/family lineages).
 */
export function findShortestConnectionPath(
  dataset: RawBibleGraphDataset,
  startId: string,
  endId: string,
  visibility?: NodeTypeVisibility,
): ConnectionPathResult | null {
  if (!startId || !endId || startId === endId) return null

  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)
  if (!nodeById.has(startId) || !nodeById.has(endId)) return null

  const isTraversable = (id: string): boolean => {
    if (!visibility || id === startId || id === endId) return true
    const node = nodeById.get(id)
    return Boolean(node && visibility[node.type])
  }

  const adj = new Map<string, Array<{ nextId: string; edge: RawBibleGraphEdge }>>()
  for (const e of dataset.edges) {
    if (!isTraversable(e.s) || !isTraversable(e.t)) continue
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
 * used by the Inspector panel so users can explore narrative sequences, family,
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
  const parents: NodeNeighborSummary[] = []
  const spouses: NodeNeighborSummary[] = []
  const siblings: NodeNeighborSummary[] = []
  const children: NodeNeighborSummary[] = []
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
      continue
    } else if (e.k === 'fam') {
      if (e.l === 'parent') {
        if (isSource) {
          children.push({ node: other, kind: e.k })
        } else {
          const parentRole = other.sub?.startsWith('Male')
            ? 'Father'
            : other.sub?.startsWith('Female')
              ? 'Mother'
              : undefined
          parents.push({ node: other, kind: e.k, detailLabel: parentRole })
        }
      } else if (e.l === 'spouse') {
        spouses.push({ node: other, kind: e.k })
      } else if (e.l === 'sibling') {
        siblings.push({ node: other, kind: e.k })
      }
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
        detailLabel:
          e.l === 'same-as' ? 'also known as' : isSource ? 'anchor site' : 'region',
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

  const byProminenceThenName = (a: NodeNeighborSummary, b: NodeNeighborSummary) =>
    b.node.refs - a.node.refs || a.node.name.localeCompare(b.node.name)

  events.sort((a, b) => (a.node.year ?? 9999) - (b.node.year ?? 9999))
  people.sort(byProminenceThenName)
  locations.sort(byProminenceThenName)
  groups.sort((a, b) => a.node.name.localeCompare(b.node.name))
  parents.sort((a, b) => {
    const rank = (d?: string) => (d === 'Father' ? 0 : d === 'Mother' ? 1 : 2)
    return rank(a.detailLabel) - rank(b.detailLabel) || byProminenceThenName(a, b)
  })
  spouses.sort(byProminenceThenName)
  siblings.sort(byProminenceThenName)
  children.sort(byProminenceThenName)

  return {
    previousEvents,
    nextEvents,
    parents,
    spouses,
    siblings,
    children,
    biographical,
    placeHierarchy,
    groups,
    people,
    events,
    locations,
  }
}

const ERA_LABEL_BY_ID = new Map<string, string>(BIBLICAL_ERAS.map((e) => [e.id, e.label]))
const searchContextCache = new WeakMap<RawBibleGraphDataset, GraphSearchContextIndex>()

function stripParenthetical(name: string): string {
  const idx = name.indexOf(' (')
  return idx > 0 ? name.slice(0, idx) : name
}

/**
 * Builds and caches (via WeakMap) concise disambiguating subtitles and pre-lowercased
 * search strings for every node in a single O(V + E) pass so keystroke searches stay O(1) per node.
 */
export function getGraphSearchContextIndex(
  dataset: RawBibleGraphDataset | null | undefined,
): GraphSearchContextIndex {
  if (!dataset) return new Map()
  const cached = searchContextCache.get(dataset)
  if (cached) return cached

  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  // Track highest-prominence parent, spouse, and child per person in one O(E) pass
  const bestParent = new Map<string, RawBibleGraphNode>()
  const bestSpouse = new Map<string, RawBibleGraphNode>()
  const bestChild = new Map<string, RawBibleGraphNode>()

  const consider = (
    map: Map<string, RawBibleGraphNode>,
    ownerId: string,
    candidate: RawBibleGraphNode,
  ) => {
    const prev = map.get(ownerId)
    if (
      !prev ||
      candidate.refs > prev.refs ||
      (candidate.refs === prev.refs && candidate.name.localeCompare(prev.name) < 0)
    ) {
      map.set(ownerId, candidate)
    }
  }

  for (const e of dataset.edges) {
    if (e.k !== 'fam') continue
    const sNode = nodeById.get(e.s)
    const tNode = nodeById.get(e.t)
    if (!sNode || !tNode) continue
    if (e.l === 'parent') {
      // Directed parent (s) -> child (t)
      consider(bestParent, tNode.id, sNode)
      consider(bestChild, sNode.id, tNode)
    } else if (e.l === 'spouse') {
      consider(bestSpouse, sNode.id, tNode)
      consider(bestSpouse, tNode.id, sNode)
    }
  }

  const index: GraphSearchContextIndex = new Map()

  for (const node of dataset.nodes) {
    const eraLabel = ERA_LABEL_BY_ID.get(node.era) ?? ''
    const bookNames = (node.books ?? [])
      .map((code) => getBibleBook(code)?.name)
      .filter((name): name is string => Boolean(name))
    const shortBooks = bookNames.slice(0, 2).join(', ')

    let familyCue = ''
    if (node.type === 'person') {
      const isFemale = Boolean(node.sub?.startsWith('Female'))
      const isMale = Boolean(node.sub?.startsWith('Male'))
      const parent = bestParent.get(node.id)
      const spouse = bestSpouse.get(node.id)
      const child = bestChild.get(node.id)
      if (parent) {
        const prefix = isFemale ? 'Daughter of' : isMale ? 'Son of' : 'Child of'
        familyCue = `${prefix} ${stripParenthetical(parent.name)}`
      } else if (spouse) {
        const prefix = isFemale ? 'Wife of' : isMale ? 'Husband of' : 'Spouse of'
        familyCue = `${prefix} ${stripParenthetical(spouse.name)}`
      } else if (child) {
        const prefix = isFemale ? 'Mother of' : isMale ? 'Father of' : 'Parent of'
        familyCue = `${prefix} ${stripParenthetical(child.name)}`
      }
    }

    let subtitle = ''
    if (node.type === 'person') {
      const hasInlineDisambiguator = node.name.includes('(')
      if (familyCue && !hasInlineDisambiguator) {
        subtitle = [familyCue, shortBooks || eraLabel].filter(Boolean).join(' · ')
      } else {
        subtitle = [eraLabel, shortBooks].filter(Boolean).join(' · ') || 'Person'
      }
    } else if (node.type === 'location') {
      const featureLabel = node.sub ? node.sub.split(' · ')[0] : 'Location'
      subtitle = [featureLabel, shortBooks || eraLabel].filter(Boolean).join(' · ')
    } else if (node.type === 'event') {
      subtitle = [node.sub, eraLabel].filter(Boolean).join(' · ') || 'Event'
    } else {
      subtitle = node.sub || 'People Group'
    }

    const nameLower = node.name.toLowerCase()
    const akaLower = (node.aka ?? []).map((a) => a.toLowerCase())
    const contextLower = [
      nameLower,
      ...akaLower,
      familyCue.toLowerCase(),
      subtitle.toLowerCase(),
      bookNames.join(' ').toLowerCase(),
      eraLabel.toLowerCase(),
    ]
      .filter(Boolean)
      .join(' ')

    index.set(node.id, {
      id: node.id,
      type: node.type,
      canonicalName: node.name,
      nameLower,
      akaLower,
      subtitle,
      contextLower,
      refs: node.refs,
    })
  }

  searchContextCache.set(dataset, index)
  return index
}

/**
 * Scores a precomputed search context entry against a trimmed, lowercased query.
 * Supports multi-word disambiguated queries like `zechariah berechiah` or `ramah 1 samuel`.
 */
export function scoreGraphSearchContext(
  ctx: GraphNodeSearchContext,
  queryLower: string,
  queryTokens: readonly string[],
): number {
  const refBoost = Math.min(200, ctx.refs)
  if (ctx.nameLower === queryLower || ctx.nameLower.startsWith(`${queryLower} (`)) {
    return 1000 + refBoost
  }
  if (ctx.nameLower.startsWith(queryLower)) return 640 + refBoost
  if (ctx.nameLower.includes(` ${queryLower}`)) return 420 + refBoost
  if (ctx.nameLower.includes(queryLower)) return 210 + refBoost

  let aliasScore = 0
  for (let i = 0; i < ctx.akaLower.length; i += 1) {
    const alias = ctx.akaLower[i]!
    if (alias === queryLower) {
      aliasScore = Math.max(aliasScore, 880 + refBoost)
    } else if (alias.startsWith(queryLower)) {
      aliasScore = Math.max(aliasScore, 560 + refBoost)
    } else if (alias.includes(queryLower)) {
      aliasScore = Math.max(aliasScore, 190 + refBoost)
    }
  }
  if (aliasScore > 0) return aliasScore

  // Multi-word contextual match (e.g. "zechariah berechiah", "ramah samuel", "mary mother")
  if (queryTokens.length >= 2) {
    for (let i = 0; i < queryTokens.length; i += 1) {
      if (!ctx.contextLower.includes(queryTokens[i]!)) return 0
    }
    const firstTokenInName =
      ctx.nameLower.startsWith(queryTokens[0]!) || ctx.nameLower.includes(` ${queryTokens[0]!}`)
    return (firstTokenInName ? 520 : 280) + refBoost
  }

  return 0
}

export interface EventGraphInverseLinks {
  nextEvents: RawBibleGraphNode[]
  subEvents: RawBibleGraphNode[]
}

/**
 * Extracts inverse chronological (`seq` successors) and hierarchical (`arc` sub-events) links
 * for an Event from the canonical graph dataset (fields only stored one-way on DatasetEvent).
 */
export function getEventGraphInverseLinks(
  dataset: RawBibleGraphDataset | null | undefined,
  eventId: string,
): EventGraphInverseLinks {
  if (!dataset || !eventId) return { nextEvents: [], subEvents: [] }
  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  const nextEvents: RawBibleGraphNode[] = []
  const subEvents: RawBibleGraphNode[] = []
  const seenNext = new Set<string>()
  const seenSub = new Set<string>()

  for (const e of dataset.edges) {
    if (e.k === 'seq' && e.s === eventId && !seenNext.has(e.t)) {
      const target = nodeById.get(e.t)
      if (target && target.type === 'event') {
        seenNext.add(e.t)
        nextEvents.push(target)
      }
    } else if (e.k === 'arc' && e.t === eventId && !seenSub.has(e.s)) {
      const child = nodeById.get(e.s)
      if (child && child.type === 'event') {
        seenSub.add(e.s)
        subEvents.push(child)
      }
    }
  }

  nextEvents.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))
  subEvents.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))
  return { nextEvents, subEvents }
}

/**
 * Collects unique locations associated with a Person (across participated events + birth/death)
 * or unique people associated with a Place (across events + birth/death) from the canonical graph.
 */
export function getAssociatedEntitiesFromGraph(
  dataset: RawBibleGraphDataset | null | undefined,
  kind: 'person' | 'location',
  entityId: string,
): {
  inGraph: boolean
  associatedPlaces: RawBibleGraphNode[]
  associatedPeople: RawBibleGraphNode[]
} {
  if (!dataset || !entityId) {
    return { inGraph: false, associatedPlaces: [], associatedPeople: [] }
  }
  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  const inGraph = nodeById.has(entityId)
  if (!inGraph) {
    return { inGraph: false, associatedPlaces: [], associatedPeople: [] }
  }

  if (kind === 'person') {
    const eventIds = new Set<string>()
    const placeIds = new Set<string>()
    for (const e of dataset.edges) {
      if (e.k === 'ep' && e.t === entityId) eventIds.add(e.s)
      else if (e.k === 'bio' && e.s === entityId) placeIds.add(e.t)
    }
    for (const e of dataset.edges) {
      if (e.k === 'el' && eventIds.has(e.s)) placeIds.add(e.t)
    }
    const associatedPlaces = Array.from(placeIds)
      .map((id) => nodeById.get(id))
      .filter((n): n is RawBibleGraphNode => Boolean(n && n.type === 'location'))
      .sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name))
    return { inGraph: true, associatedPlaces, associatedPeople: [] }
  }

  const eventIds = new Set<string>()
  const personIds = new Set<string>()
  for (const e of dataset.edges) {
    if (e.k === 'el' && e.t === entityId) eventIds.add(e.s)
    else if (e.k === 'bio' && e.t === entityId) personIds.add(e.s)
  }
  for (const e of dataset.edges) {
    if (e.k === 'ep' && eventIds.has(e.s)) personIds.add(e.t)
  }
  const associatedPeople = Array.from(personIds)
    .map((id) => nodeById.get(id))
    .filter((n): n is RawBibleGraphNode => Boolean(n && n.type === 'person'))
    .sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name))
  return { inGraph: true, associatedPlaces: [], associatedPeople }
}

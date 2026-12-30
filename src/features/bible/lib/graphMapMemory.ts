import type {
  GraphLayoutMode,
  GraphNodeType,
  NodeTypeVisibility,
} from '@/features/bible/lib/bibleGraphMap'
import type { BiblicalEraId } from '@/features/bible/lib/theographicApi'

export interface GraphViewport {
  x: number
  y: number
  zoom: number
}

export interface GraphMapSnapshot {
  visibility: NodeTypeVisibility
  layoutMode: GraphLayoutMode
  selectedEra: BiblicalEraId
  testament?: 'OT' | 'NT'
  book?: string
  selectedNodeId: string | null
  pathTargetId: string | null
  isolateNeighborhood: boolean
  isolateDepth: 1 | 2
  viewport: GraphViewport | null
  updatedAt: number
}

const STORAGE_KEY = 'devo.bibleGraph.mapState.v2'
const LATEST_KEY = '__latest__'
const MAX_ENTRIES = 20

const VALID_ERAS = new Set<BiblicalEraId>([
  'all',
  'patriarchs',
  'exodus',
  'judges',
  'united-kingdom',
  'divided-kingdom',
  'exile-return',
  'life-of-jesus',
  'early-church',
])

const VALID_LAYOUTS = new Set<GraphLayoutMode>(['web', 'timeline'])
const VALID_LAYERS: readonly GraphNodeType[] = ['person', 'event', 'location', 'group']

const snapshotCache = new Map<string, GraphMapSnapshot>()
let hydratedFromSession = false

/**
 * In-memory settled node coordinates shared across mounts within the tab so
 * navigating away (e.g. to a Person or Timeline entry) and pressing Back
 * restores the exact constellation geometry without re-scrambling.
 */
const settledNodePositions = new Map<string, { x: number; y: number }>()

export function getSavedGraphNodePositions(): Map<string, { x: number; y: number }> {
  return settledNodePositions
}

export function clearSavedGraphNodePositions(): void {
  settledNodePositions.clear()
}

function isValidVisibility(raw: unknown): raw is NodeTypeVisibility {
  if (!raw || typeof raw !== 'object') return false
  const v = raw as Record<string, unknown>
  return (
    typeof v.person === 'boolean' &&
    typeof v.event === 'boolean' &&
    typeof v.location === 'boolean' &&
    typeof v.group === 'boolean' &&
    (v.person || v.event || v.location || v.group)
  )
}

function isValidViewport(raw: unknown): raw is GraphViewport {
  if (!raw || typeof raw !== 'object') return false
  const vp = raw as Record<string, unknown>
  return (
    typeof vp.x === 'number' &&
    Number.isFinite(vp.x) &&
    typeof vp.y === 'number' &&
    Number.isFinite(vp.y) &&
    typeof vp.zoom === 'number' &&
    Number.isFinite(vp.zoom) &&
    vp.zoom > 0
  )
}

function hydrateCache(): void {
  if (hydratedFromSession || typeof window === 'undefined') return
  hydratedFromSession = true
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (
        isValidVisibility(item.visibility) &&
        typeof item.layoutMode === 'string' &&
        VALID_LAYOUTS.has(item.layoutMode as GraphLayoutMode) &&
        typeof item.selectedEra === 'string' &&
        VALID_ERAS.has(item.selectedEra as BiblicalEraId) &&
        (item.selectedNodeId === null || typeof item.selectedNodeId === 'string') &&
        (item.pathTargetId === null ||
          item.pathTargetId === undefined ||
          typeof item.pathTargetId === 'string') &&
        typeof item.isolateNeighborhood === 'boolean' &&
        (item.viewport === null || isValidViewport(item.viewport)) &&
        typeof item.updatedAt === 'number'
      ) {
        snapshotCache.set(key, {
          visibility: item.visibility,
          layoutMode: item.layoutMode as GraphLayoutMode,
          selectedEra: item.selectedEra as BiblicalEraId,
          testament:
            item.testament === 'OT' || item.testament === 'NT' ? item.testament : undefined,
          book: typeof item.book === 'string' && item.book ? item.book : undefined,
          selectedNodeId: item.selectedNodeId,
          pathTargetId: typeof item.pathTargetId === 'string' ? item.pathTargetId : null,
          isolateNeighborhood: item.isolateNeighborhood,
          isolateDepth: item.isolateDepth === 2 ? 2 : 1,
          viewport: item.viewport,
          updatedAt: item.updatedAt,
        })
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function flushCache(): void {
  if (typeof window === 'undefined') return
  try {
    if (snapshotCache.size > MAX_ENTRIES) {
      const latest = snapshotCache.get(LATEST_KEY)
      const sorted = Array.from(snapshotCache.entries())
        .filter(([k]) => k !== LATEST_KEY)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      snapshotCache.clear()
      for (const [k, v] of sorted.slice(0, MAX_ENTRIES - 1)) {
        snapshotCache.set(k, v)
      }
      if (latest) snapshotCache.set(LATEST_KEY, latest)
    }
    const obj: Record<string, GraphMapSnapshot> = {}
    for (const [k, v] of snapshotCache.entries()) {
      obj[k] = v
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj))
  } catch {
    // Ignore quota / private-mode write errors
  }
}

/** Reads a saved graph snapshot for a specific router history entry key. */
export function readGraphMapSnapshot(historyKey: string): GraphMapSnapshot | null {
  if (!historyKey) return null
  hydrateCache()
  return snapshotCache.get(historyKey) ?? null
}

/** Reads the most recent graph snapshot saved during this browser session. */
export function readLatestGraphMapSnapshot(): GraphMapSnapshot | null {
  hydrateCache()
  return snapshotCache.get(LATEST_KEY) ?? null
}

/** Persists the current graph filters, layout, focus, path, and camera viewport. */
export function writeGraphMapSnapshot(
  historyKey: string,
  snapshot: Omit<GraphMapSnapshot, 'updatedAt'>,
): void {
  hydrateCache()
  const record: GraphMapSnapshot = {
    ...snapshot,
    updatedAt: Date.now(),
  }
  if (historyKey) {
    snapshotCache.set(historyKey, record)
  }
  snapshotCache.set(LATEST_KEY, record)
  flushCache()
}

/** Clears the latest session snapshot (used when the user explicitly resets the graph view). */
export function clearLatestGraphMapSnapshot(historyKey?: string): void {
  hydrateCache()
  snapshotCache.delete(LATEST_KEY)
  if (historyKey) {
    snapshotCache.delete(historyKey)
  }
  flushCache()
}

/** Encodes active node-type toggles into a compact URL param (omitted when all 4 are active). */
export function serializeGraphLayersParam(visibility: NodeTypeVisibility): string | undefined {
  const active = VALID_LAYERS.filter((layer) => visibility[layer])
  if (active.length === 0 || active.length === VALID_LAYERS.length) {
    return undefined
  }
  return active.join(',')
}

/** Parses a `layers` URL search param back into `NodeTypeVisibility` (returns null if invalid/default). */
export function parseGraphLayersParam(raw?: string): NodeTypeVisibility | null {
  if (!raw) return null
  const parts = raw
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is GraphNodeType =>
      p === 'person' || p === 'event' || p === 'location' || p === 'group',
    )
  if (parts.length === 0) return null
  const set = new Set<GraphNodeType>(parts)
  return {
    person: set.has('person'),
    event: set.has('event'),
    location: set.has('location'),
    group: set.has('group'),
  }
}

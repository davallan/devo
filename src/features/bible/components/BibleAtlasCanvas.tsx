import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import type { FeatureCollection } from 'geojson'
import { X } from 'lucide-react'
import {
  type GeoJSONSource,
  LngLatBounds,
  Map as MapLibreMap,
  type MapMouseEvent,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { AtlasCameraState } from '@/features/bible/lib/atlasMapMemory'
import type { AtlasFeatureCategory, AtlasPlace } from '@/features/bible/lib/bibleAtlas'
import {
  ATLAS_CATEGORY_DOT_CLASS,
  readAtlasCategoryCanvasColors,
} from '@/features/bible/lib/bibleEntityTheme'
import { cn } from '@/lib/utils'

// MapLibre v6 resolves its worker relative to `import.meta.url`, which breaks under
// Vite bundling/pre-bundling unless explicitly pointed at the Vite-resolved worker asset.
setWorkerUrl(maplibreWorkerUrl)

export interface BibleAtlasCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  flyToPlace: (lng: number, lat: number, zoom?: number) => void
  fitCoordinates: (
    coords: ReadonlyArray<[number, number]>,
    options?: { expectInspector?: boolean },
  ) => void
  resetView: () => void
  getCamera: () => AtlasCameraState | null
}

interface BibleAtlasCanvasProps {
  places: readonly AtlasPlace[]
  selectedPlaceId: string | null
  highlightedPlaceIds?: ReadonlySet<string> | null
  showModernOverlay: boolean
  terrain3d: boolean
  /** True when the desktop right-side floating inspector overlay is open. */
  hasRightOverlay?: boolean
  initialCamera?: AtlasCameraState | null
  onSelectPlace: (placeId: string | null) => void
  onCameraChange?: (camera: AtlasCameraState) => void
  className?: string
}

/** Default framing centered on the Holy Land & Eastern Mediterranean biblical world. */
const DEFAULT_CENTER: [number, number] = [34.8, 32.6]
const DEFAULT_ZOOM = 5.4
/** Geographic radius (~220m) within which co-located sites collapse into a single `{Name} (+N)` stack. */
const CO_LOCATED_DEG = 0.002
/** Max sites rendered as a radial spiderfy before switching to an anchored leader-line card. */
const MAX_RADIAL_SPIDERFY_SITES = 8
/** Desktop floating inspector width (`w-84` = 336px + `right-4` = 16px) shown at `lg:` (`>= 1024px`). */
const DESKTOP_RIGHT_SIDEBAR_INSET_PX = 352
const DESKTOP_SIDEBAR_MIN_VIEWPORT_PX = 1024

function getDesktopRightInset(containerWidth: number, hasOverlay: boolean): number {
  if (!hasOverlay || typeof window === 'undefined') return 0
  if (window.innerWidth < DESKTOP_SIDEBAR_MIN_VIEWPORT_PX) return 0
  return Math.min(DESKTOP_RIGHT_SIDEBAR_INSET_PX, Math.floor(containerWidth * 0.45))
}

interface AtlasThemeColors {
  isDark: boolean
  land: string
  water: string
  waterLine: string
  waterway: string
  wood: string
  hillShadow: string
  hillHighlight: string
  hillAccent: string
  modernBorder: string
  modernText: string
  waterLabel: string
  primary: string
  text: string
  textHalo: string
  strokeSurface: string
  categoryColors: Record<AtlasFeatureCategory, string>
}

function readAtlasThemeColors(): AtlasThemeColors {
  if (typeof window === 'undefined') {
    return {
      isDark: false,
      land: '#FAF5EB',
      water: '#9EC5DE',
      waterLine: '#5A89A8',
      waterway: '#528DB3',
      wood: '#DCE6CC',
      hillShadow: '#6F5D48',
      hillHighlight: '#FFFFFF',
      hillAccent: '#8F7960',
      modernBorder: '#6B5E4E',
      modernText: '#52493F',
      waterLabel: '#2E5B78',
      primary: '#7C5338',
      text: '#14110F',
      textHalo: '#FFFFFF',
      strokeSurface: '#FFFFFF',
      categoryColors: readAtlasCategoryCanvasColors(null, false),
    }
  }

  const root = document.documentElement
  const theme = root.getAttribute('data-color-theme') ?? 'parchment'
  const isDark = root.classList.contains('dark') || theme === 'midnight'
  const styles = getComputedStyle(root)
  const primary = styles.getPropertyValue('--primary').trim() || (isDark ? '#E2B484' : '#7C5338')

  if (isDark) {
    // High-contrast nocturnal atlas: crisp lighter slate/charcoal land against deep ocean blue
    const landByTheme: Record<string, string> = {
      midnight: '#1D2129',
      slate: '#232934',
      sage: '#1F2823',
      sepia: '#2A231C',
      parchment: '#26231F',
    }
    const waterByTheme: Record<string, string> = {
      midnight: '#060D17',
      slate: '#0A1626',
      sage: '#0A1821',
      sepia: '#0E1924',
      parchment: '#0B1724',
    }
    return {
      isDark: true,
      land: landByTheme[theme] ?? '#26231F',
      water: waterByTheme[theme] ?? '#0B1724',
      waterLine: '#446D91',
      waterway: '#3D749E',
      wood: '#253328',
      hillShadow: '#070709',
      hillHighlight: '#504A42',
      hillAccent: '#3C362E',
      modernBorder: '#9A938A',
      modernText: '#BDB6AD',
      waterLabel: '#7EB0D6',
      primary,
      text: '#FFFFFF',
      textHalo: '#0F0E0D',
      strokeSurface: '#121110',
      categoryColors: readAtlasCategoryCanvasColors(styles, true),
    }
  }

  // High-contrast editorial atlas: bright warm paper land against vivid Mediterranean blue
  const landByTheme: Record<string, string> = {
    sepia: '#F6EEDB',
    sage: '#F2F6F0',
    slate: '#F3F6FA',
    parchment: '#FAF5EB',
  }
  const waterByTheme: Record<string, string> = {
    sepia: '#9BC1D4',
    sage: '#9AC3D4',
    slate: '#9CC1DE',
    parchment: '#9EC5DE',
  }
  return {
    isDark: false,
    land: landByTheme[theme] ?? '#FAF5EB',
    water: waterByTheme[theme] ?? '#9EC5DE',
    waterLine: '#5583A2',
    waterway: '#4E89B0',
    wood: '#DCE6CC',
    hillShadow: '#6F5D48',
    hillHighlight: '#FFFFFF',
    hillAccent: '#8F7960',
    modernBorder: '#6B5E4E',
    modernText: '#4F473E',
    waterLabel: '#2B5975',
    primary,
    text: '#14110F',
    textHalo: '#FFFFFF',
    strokeSurface: '#FFFFFF',
    categoryColors: readAtlasCategoryCanvasColors(styles, false),
  }
}

interface SiteStack {
  id: string
  members: AtlasPlace[]
}

interface SiteStackIndex {
  stacks: SiteStack[]
  stackById: Map<string, SiteStack>
  stackByPlaceId: Map<string, SiteStack>
}

function getPlaceProminence(place: AtlasPlace): number {
  return place.events.length * 12 + Math.min(250, place.refs)
}

/**
 * Deterministically groups truly co-located biblical sites (within ~220m) into stable
 * stacks so they render as a single `{Primary} (+N)` marker with zero zoom flicker.
 */
function computeSiteStacks(places: readonly AtlasPlace[]): SiteStackIndex {
  const n = places.length
  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => {
    let cur = i
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]!]!
      cur = parent[cur]!
    }
    return cur
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }

  const threshSq = CO_LOCATED_DEG * CO_LOCATED_DEG
  for (let i = 0; i < n; i += 1) {
    const a = places[i]!
    for (let j = i + 1; j < n; j += 1) {
      const b = places[j]!
      const dLat = a.lat - b.lat
      const dLng = a.lng - b.lng
      if (dLat * dLat + dLng * dLng <= threshSq) {
        union(i, j)
      }
    }
  }

  const groups = new Map<number, AtlasPlace[]>()
  for (let i = 0; i < n; i += 1) {
    const r = find(i)
    const list = groups.get(r)
    if (list) list.push(places[i]!)
    else groups.set(r, [places[i]!])
  }

  const stacks: SiteStack[] = []
  const stackById = new Map<string, SiteStack>()
  const stackByPlaceId = new Map<string, SiteStack>()

  for (const members of groups.values()) {
    members.sort(
      (a, b) =>
        getPlaceProminence(b) - getPlaceProminence(a) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    )
    const stack: SiteStack = {
      id: members[0]!.id,
      members,
    }
    stacks.push(stack)
    stackById.set(stack.id, stack)
    for (const m of members) {
      stackByPlaceId.set(m.id, stack)
    }
  }

  return { stacks, stackById, stackByPlaceId }
}

function getActiveStackMembers(
  stack: SiteStack,
  selectedPlaceId: string | null,
  highlightedPlaceIds?: ReadonlySet<string> | null,
): AtlasPlace[] {
  if (highlightedPlaceIds && highlightedPlaceIds.size > 0) {
    const matched = stack.members.filter(
      (p) => highlightedPlaceIds.has(p.id) || p.id === selectedPlaceId,
    )
    if (matched.length > 0) return matched
  }
  return stack.members
}

function getStackRepresentative(
  activeMembers: readonly AtlasPlace[],
  selectedPlaceId: string | null,
  highlightedPlaceIds?: ReadonlySet<string> | null,
): AtlasPlace {
  if (selectedPlaceId) {
    const sel = activeMembers.find((p) => p.id === selectedPlaceId)
    if (sel) return sel
  }
  if (highlightedPlaceIds && highlightedPlaceIds.size > 0) {
    const hl = activeMembers.find((p) => highlightedPlaceIds.has(p.id))
    if (hl) return hl
  }
  return activeMembers[0]!
}

type ExpansionState =
  | { kind: 'stack'; stackId: string; locked: boolean }
  | { kind: 'tap-overlap'; stackIds: string[]; locked: true }

interface RadialCalloutItem {
  id: string
  name: string
  category: AtlasFeatureCategory
  pinX: number
  pinY: number
  labelX: number
  labelY: number
  isSelected: boolean
  isHighlighted: boolean
}

interface CardCalloutItem {
  id: string
  name: string
  category: AtlasFeatureCategory
  eventCount: number
  isSelected: boolean
  isHighlighted: boolean
}

type ExpandedOverlay =
  | {
      mode: 'radial'
      locked: boolean
      suppressStackIds: string[]
      items: RadialCalloutItem[]
    }
  | {
      mode: 'card'
      locked: boolean
      suppressStackIds: string[]
      pinX: number
      pinY: number
      cardX: number
      cardY: number
      cardW: number
      anchorX: number
      anchorY: number
      items: CardCalloutItem[]
    }

/**
 * Computes screen-space positions for an expanded multi-site stack or tapped overlap cluster.
 * Uses deterministic member ordering so clicking between sites never shuffles or jumps pills.
 * Uses radial leader-line pills for 2–8 sites and an anchored leader-line card for 9+ sites.
 */
function computeExpandedOverlay(
  map: MapLibreMap,
  expansion: ExpansionState | null,
  stackIndex: SiteStackIndex,
  selectedPlaceId: string | null,
  highlightedPlaceIds: ReadonlySet<string> | null | undefined,
  rightInset: number,
): ExpandedOverlay | null {
  if (!expansion) return null
  const container = map.getContainer()
  const width = container.clientWidth
  const height = container.clientHeight
  if (width < 120 || height < 120) return null

  const entries: Array<{
    place: AtlasPlace
    pinX: number
    pinY: number
    isSelected: boolean
    isHighlighted: boolean
  }> = []
  const suppressStackIds: string[] = []

  if (expansion.kind === 'stack') {
    const stack = stackIndex.stackById.get(expansion.stackId)
    if (!stack) return null
    const activeMembers = getActiveStackMembers(stack, selectedPlaceId, highlightedPlaceIds)
    if (activeMembers.length < 2) return null
    const rep = getStackRepresentative(activeMembers, selectedPlaceId, highlightedPlaceIds)
    const pt = map.project([rep.lng, rep.lat])
    if (pt.x < -80 || pt.x > width + 80 || pt.y < -80 || pt.y > height + 80) return null
    suppressStackIds.push(stack.id)
    for (const place of activeMembers) {
      entries.push({
        place,
        pinX: pt.x,
        pinY: pt.y,
        isSelected: place.id === selectedPlaceId,
        isHighlighted: Boolean(highlightedPlaceIds?.has(place.id)),
      })
    }
  } else {
    const projectedStacks: Array<{ stack: SiteStack; members: AtlasPlace[]; x: number; y: number }> =
      []
    for (const sid of expansion.stackIds) {
      const stack = stackIndex.stackById.get(sid)
      if (!stack) continue
      const members = getActiveStackMembers(stack, selectedPlaceId, highlightedPlaceIds)
      if (members.length === 0) continue
      const rep = getStackRepresentative(members, selectedPlaceId, highlightedPlaceIds)
      const pt = map.project([rep.lng, rep.lat])
      if (pt.x < -80 || pt.x > width + 80 || pt.y < -80 || pt.y > height + 80) continue
      projectedStacks.push({ stack, members, x: pt.x, y: pt.y })
    }
    if (projectedStacks.length < 2) return null

    // Verify at least two of the tapped stacks are still close on screen; otherwise auto-collapse
    let stillOverlapping = false
    for (let i = 0; i < projectedStacks.length && !stillOverlapping; i += 1) {
      for (let j = i + 1; j < projectedStacks.length; j += 1) {
        const dx = projectedStacks[i]!.x - projectedStacks[j]!.x
        const dy = projectedStacks[i]!.y - projectedStacks[j]!.y
        if (dx * dx + dy * dy <= 48 * 48) {
          stillOverlapping = true
          break
        }
      }
    }
    if (!stillOverlapping) return null

    for (const ps of projectedStacks) {
      suppressStackIds.push(ps.stack.id)
      for (const place of ps.members) {
        entries.push({
          place,
          pinX: ps.x,
          pinY: ps.y,
          isSelected: place.id === selectedPlaceId,
          isHighlighted: Boolean(highlightedPlaceIds?.has(place.id)),
        })
      }
    }
    entries.sort(
      (a, b) =>
        getPlaceProminence(b.place) - getPlaceProminence(a.place) ||
        a.place.name.localeCompare(b.place.name) ||
        a.place.id.localeCompare(b.place.id),
    )
  }

  if (entries.length < 2) return null

  const cx = entries.reduce((sum, e) => sum + e.pinX, 0) / entries.length
  const cy = entries.reduce((sum, e) => sum + e.pinY, 0) / entries.length

  // Large stacks (9+ sites, e.g. Jerusalem's 17 sites): anchor a clean scrollable card with a leader line
  if (entries.length > MAX_RADIAL_SPIDERFY_SITES) {
    const cardW = Math.min(232, Math.max(180, width - rightInset - 36))
    const estimatedCardH = Math.min(296, 38 + entries.length * 32)
    const maxRight = Math.max(cardW + 16, width - rightInset - 16)
    const gap = 34
    const fitsRight = cx + gap + cardW <= maxRight
    const rawCardX = fitsRight ? cx + gap : cx - gap - cardW
    const cardX = Math.max(12, Math.min(maxRight - cardW, rawCardX))
    const minTop = 84
    const maxTop = Math.max(minTop, height - estimatedCardH - 28)
    const cardY = Math.max(minTop, Math.min(maxTop, cy - estimatedCardH * 0.45))

    const cardIsRight = cardX >= cx
    const anchorX = cardIsRight ? cardX : cardX + cardW
    const anchorY = Math.max(cardY + 18, Math.min(cardY + estimatedCardH - 18, cy))

    return {
      mode: 'card',
      locked: expansion.locked,
      suppressStackIds,
      pinX: cx,
      pinY: cy,
      cardX,
      cardY,
      cardW,
      anchorX,
      anchorY,
      items: entries.map((e) => ({
        id: e.place.id,
        name: e.place.name,
        category: e.place.category,
        eventCount: e.place.events.length,
        isSelected: e.isSelected,
        isHighlighted: e.isHighlighted,
      })),
    }
  }

  // 2–8 sites: deterministic radial leader-line fan
  const k = entries.length
  const baseRadius = 48 + Math.min(36, (k - 2) * 8)
  const rx = baseRadius * 1.38
  const ry = baseRadius * 0.94
  const startAngle = k === 2 ? -Math.PI * 0.22 : -Math.PI * 0.5

  const items: RadialCalloutItem[] = entries.map((entry, i) => {
    const theta = startAngle + (i / k) * Math.PI * 2
    return {
      id: entry.place.id,
      name: entry.place.name,
      category: entry.place.category,
      pinX: entry.pinX,
      pinY: entry.pinY,
      labelX: cx + Math.cos(theta) * rx,
      labelY: cy + Math.sin(theta) * ry,
      isSelected: entry.isSelected,
      isHighlighted: entry.isHighlighted,
    }
  })

  // Gentle viewport-edge clamping & non-overlap repulsion pass
  const marginX = 56
  const marginTop = 96
  const marginBottom = 56
  const boxW = 98
  const boxH = 28
  const maxLabelX = Math.max(marginX, width - marginX - rightInset)

  for (let iter = 0; iter < 5; iter += 1) {
    for (let i = 0; i < items.length; i += 1) {
      const a = items[i]!
      for (let j = i + 1; j < items.length; j += 1) {
        const b = items[j]!
        const dx = b.labelX - a.labelX
        const dy = b.labelY - a.labelY
        const overlapX = boxW - Math.abs(dx)
        const overlapY = boxH - Math.abs(dy)
        if (overlapX > 0 && overlapY > 0) {
          if (overlapY <= overlapX) {
            const push = (overlapY / 2 + 1) * (dy >= 0 ? 1 : -1)
            a.labelY -= push
            b.labelY += push
          } else {
            const push = (overlapX / 2 + 1) * (dx >= 0 ? 1 : -1)
            a.labelX -= push
            b.labelX += push
          }
        }
      }
      a.labelX = Math.max(marginX, Math.min(maxLabelX, a.labelX))
      a.labelY = Math.max(marginTop, Math.min(height - marginBottom, a.labelY))
    }
  }

  return {
    mode: 'radial',
    locked: expansion.locked,
    suppressStackIds,
    items,
  }
}

function buildPlacesGeoJson(
  stacks: readonly SiteStack[],
  selectedPlaceId: string | null,
  highlightedPlaceIds?: ReadonlySet<string> | null,
): FeatureCollection {
  const hasHighlight = Boolean(highlightedPlaceIds && highlightedPlaceIds.size > 0)
  const hasFocusDimming = Boolean(selectedPlaceId) || hasHighlight
  // When the user filters to a smaller subset (e.g. Mountains, Islands, a Book, or an Era),
  // promote those matching places into Tier 1 so their labels appear immediately at any zoom.
  const isSparseFilteredView = stacks.length > 0 && stacks.length <= 160

  return {
    type: 'FeatureCollection',
    features: stacks.map((stack) => {
      const activeMembers = getActiveStackMembers(stack, selectedPlaceId, highlightedPlaceIds)
      const rep = getStackRepresentative(activeMembers, selectedPlaceId, highlightedPlaceIds)
      const stackCount = activeMembers.length
      const isSelected = Boolean(selectedPlaceId && activeMembers.some((p) => p.id === selectedPlaceId))
      const isHighlighted = Boolean(
        hasHighlight && activeMembers.some((p) => highlightedPlaceIds!.has(p.id)),
      )
      const prominence = Math.max(...activeMembers.map(getPlaceProminence))
      const isDirectoryOnly = activeMembers.every((p) => p.isDirectoryOnly)
      const displayName = stackCount > 1 ? `${rep.name} (+${stackCount - 1})` : rep.name
      const labelTier = isSelected
        ? 0
        : isHighlighted || isSparseFilteredView || (!isDirectoryOnly && prominence >= 35)
          ? 1
          : !isDirectoryOnly
            ? 2
            : 3

      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [rep.lng, rep.lat],
        },
        properties: {
          id: rep.id,
          stackId: stack.id,
          name: displayName,
          rawName: rep.name,
          category: rep.category,
          stackCount,
          eventCount: rep.events.length,
          refs: rep.refs,
          prominence,
          isMinor: isDirectoryOnly ? 1 : 0,
          labelTier,
          sortKey: isSelected
            ? -100000
            : isHighlighted
              ? -50000 - prominence
              : isDirectoryOnly
                ? 5000 - prominence
                : -prominence,
          isSelected: isSelected ? 1 : 0,
          isHighlighted: isHighlighted ? 1 : 0,
          dimmed: hasFocusDimming && !isHighlighted && !isSelected ? 1 : 0,
        },
      }
    }),
  }
}

const PLACE_LABEL_LAYERS = [
  'places-label-selected',
  'places-label-major',
  'places-label-secondary',
  'places-label-minor',
] as const

const INTERACTIVE_MARKER_LAYERS = [
  'places-circle',
  'places-stack-ring',
  'places-selected-circle',
  'places-selected-stack-ring',
] as const
const INTERACTIVE_HIT_LAYERS = [...INTERACTIVE_MARKER_LAYERS, ...PLACE_LABEL_LAYERS] as const

const PLACE_LABEL_BASE_FILTERS = {
  'places-label-selected': ['==', ['get', 'isSelected'], 1],
  'places-label-major': ['all', ['==', ['get', 'labelTier'], 1], ['!=', ['get', 'isSelected'], 1]],
  'places-label-secondary': [
    'all',
    ['==', ['get', 'labelTier'], 2],
    ['!=', ['get', 'isSelected'], 1],
  ],
  'places-label-minor': ['all', ['==', ['get', 'labelTier'], 3], ['!=', ['get', 'isSelected'], 1]],
} as const

/**
 * Builds an open-source, high-contrast Biblical Atlas MapLibre style using:
 *   - OpenFreeMap vector tiles (OSM ODbL, no API key)
 *   - OpenFreeMap Natural Earth shaded relief (z0–6)
 *   - AWS Open Data Terrarium DEM elevation tiles (hillshade + optional 3D terrain, no API key)
 * Strips modern roads, highways, railways, airports, and buildings by default.
 */
function buildBiblicalAtlasStyle(
  colors: AtlasThemeColors,
  showModernOverlay: boolean,
  initialPlaces: FeatureCollection,
): StyleSpecification {
  const modernVisibility = showModernOverlay ? 'visible' : 'none'

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
      ne2_shaded: {
        type: 'raster',
        tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 6,
      },
      'aws-terrarium': {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 14,
        encoding: 'terrarium',
      },
      'biblical-places': {
        type: 'geojson',
        data: initialPlaces,
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': colors.land,
        },
      },
      {
        id: 'natural-earth-relief',
        type: 'raster',
        source: 'ne2_shaded',
        maxzoom: 7,
        paint: {
          'raster-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            2,
            colors.isDark ? 0.24 : 0.34,
            6,
            colors.isDark ? 0.12 : 0.2,
            7,
            0,
          ],
          'raster-saturation': colors.isDark ? -0.55 : -0.25,
          'raster-contrast': colors.isDark ? 0.1 : 0.18,
        },
      },
      {
        id: 'landcover-wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
        paint: {
          'fill-color': colors.wood,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.24, 9, 0.48],
        },
      },
      {
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'aws-terrarium',
        minzoom: 5,
        paint: {
          'hillshade-shadow-color': colors.hillShadow,
          'hillshade-highlight-color': colors.hillHighlight,
          'hillshade-accent-color': colors.hillAccent,
          'hillshade-exaggeration': colors.isDark ? 0.62 : 0.52,
          'hillshade-illumination-direction': 315,
        },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: {
          'fill-color': colors.water,
        },
      },
      {
        id: 'water-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: {
          'line-color': colors.waterLine,
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.1, 8, 1.75],
        },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: {
          'line-color': colors.waterway,
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.0, 9, 2.3],
          'line-opacity': 0.95,
        },
      },
      {
        id: 'water-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        minzoom: 3,
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10.5, 7, 13.5],
          'text-letter-spacing': 0.16,
          'text-max-width': 8,
        },
        paint: {
          'text-color': colors.waterLabel,
          'text-halo-color': colors.water,
          'text-halo-width': 1.5,
          'text-opacity': 0.9,
        },
      },
      // Optional Modern Reference Overlay (off by default)
      {
        id: 'modern-boundary',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: {
          visibility: modernVisibility,
        },
        paint: {
          'line-color': colors.modernBorder,
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.0, 8, 1.6],
          'line-dasharray': [4, 3],
          'line-opacity': 0.72,
        },
      },
      {
        id: 'modern-place-country',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['==', ['get', 'class'], 'country'],
        layout: {
          visibility: modernVisibility,
          'text-field': ['upcase', ['coalesce', ['get', 'name:en'], ['get', 'name']]],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10, 7, 12.5],
          'text-letter-spacing': 0.18,
        },
        paint: {
          'text-color': colors.modernText,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 1.5,
          'text-opacity': 0.78,
        },
      },
      {
        id: 'modern-place-city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 5,
        filter: ['==', ['get', 'class'], 'city'],
        layout: {
          visibility: modernVisibility,
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 10, 12],
        },
        paint: {
          'text-color': colors.modernText,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 1.5,
          'text-opacity': 0.7,
        },
      },
      // Halo for Person / Event Associated Locations (unselected)
      {
        id: 'places-highlight-halo',
        type: 'circle',
        source: 'biblical-places',
        filter: ['all', ['==', ['get', 'isHighlighted'], 1], ['!=', ['get', 'isSelected'], 1]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 11, 9, 15],
          'circle-color': colors.primary,
          'circle-opacity': 0.24,
          'circle-stroke-width': 1.6,
          'circle-stroke-color': colors.primary,
          'circle-stroke-opacity': 0.72,
        },
      },
      // Subtle concentric outer ring on multi-site (+N) markers (unselected)
      {
        id: 'places-stack-ring',
        type: 'circle',
        source: 'biblical-places',
        filter: ['all', ['!=', ['get', 'isSelected'], 1], ['>', ['get', 'stackCount'], 1]],
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            [
              'case',
              ['==', ['get', 'isHighlighted'], 1],
              10.2,
              ['>=', ['get', 'prominence'], 220],
              9.6,
              ['>=', ['get', 'prominence'], 70],
              8.2,
              7.0,
            ],
            8,
            [
              'case',
              ['==', ['get', 'isHighlighted'], 1],
              12.2,
              ['>=', ['get', 'prominence'], 220],
              11.6,
              ['>=', ['get', 'prominence'], 70],
              10.0,
              8.6,
            ],
          ],
          'circle-color': 'rgba(0, 0, 0, 0)',
          'circle-stroke-width': 1.4,
          'circle-stroke-color': [
            'match',
            ['get', 'category'],
            'city',
            colors.categoryColors.city,
            'region',
            colors.categoryColors.region,
            'mountain',
            colors.categoryColors.mountain,
            'water',
            colors.categoryColors.water,
            'landmark',
            colors.categoryColors.landmark,
            'island',
            colors.categoryColors.island,
            colors.categoryColors.other,
          ],
          'circle-stroke-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.55, 0.72],
        },
      },
      // Unselected Biblical Place Markers
      {
        id: 'places-circle',
        type: 'circle',
        source: 'biblical-places',
        filter: ['!=', ['get', 'isSelected'], 1],
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            [
              'case',
              ['==', ['get', 'isHighlighted'], 1],
              7.2,
              ['>=', ['get', 'prominence'], 220],
              6.6,
              ['>=', ['get', 'prominence'], 70],
              5.2,
              ['==', ['get', 'isMinor'], 1],
              2.6,
              4.0,
            ],
            8,
            [
              'case',
              ['==', ['get', 'isHighlighted'], 1],
              9.0,
              ['>=', ['get', 'prominence'], 220],
              8.4,
              ['>=', ['get', 'prominence'], 70],
              6.8,
              ['==', ['get', 'isMinor'], 1],
              4.4,
              5.4,
            ],
          ],
          'circle-color': [
            'match',
            ['get', 'category'],
            'city',
            colors.categoryColors.city,
            'region',
            colors.categoryColors.region,
            'mountain',
            colors.categoryColors.mountain,
            'water',
            colors.categoryColors.water,
            'landmark',
            colors.categoryColors.landmark,
            'island',
            colors.categoryColors.island,
            colors.categoryColors.other,
          ],
          'circle-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5,
            [
              'case',
              ['all', ['==', ['get', 'dimmed'], 1], ['==', ['get', 'isMinor'], 1]],
              0.18,
              ['==', ['get', 'dimmed'], 1],
              0.72,
              ['==', ['get', 'isHighlighted'], 1],
              1,
              ['==', ['get', 'isMinor'], 1],
              0.2,
              0.92,
            ],
            8.5,
            [
              'case',
              ['all', ['==', ['get', 'dimmed'], 1], ['==', ['get', 'isMinor'], 1]],
              0.58,
              ['==', ['get', 'dimmed'], 1],
              0.78,
              ['==', ['get', 'isMinor'], 1],
              0.74,
              1,
            ],
          ],
          'circle-stroke-width': [
            'case',
            ['==', ['get', 'isHighlighted'], 1],
            2.2,
            ['==', ['get', 'isMinor'], 1],
            1.1,
            1.8,
          ],
          'circle-stroke-color': colors.strokeSurface,
          'circle-stroke-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.78, 1],
        },
      },
      // Tier 3: Minor Directory-Only Sites (local zoom+, placed last in collision order)
      {
        id: 'places-label-minor',
        type: 'symbol',
        source: 'biblical-places',
        minzoom: 7.4,
        filter: PLACE_LABEL_BASE_FILTERS['places-label-minor'] as unknown as never,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7.4, 9.5, 10.5, 11],
          'text-offset': [0, 1.05],
          'text-anchor': 'top',
          'text-max-width': 8.5,
          'text-padding': 7,
          'symbol-sort-key': ['get', 'sortKey'],
          'text-optional': false,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 1.4,
          'text-halo-blur': 0.25,
          'text-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7.4,
            ['case', ['==', ['get', 'dimmed'], 1], 0.14, 0.18],
            8.4,
            ['case', ['==', ['get', 'dimmed'], 1], 0.56, 0.72],
          ],
        },
      },
      // Tier 2: Secondary Graph Sites (regional zoom+, lighter weight, yields to major landmarks)
      {
        id: 'places-label-secondary',
        type: 'symbol',
        source: 'biblical-places',
        minzoom: 5.5,
        filter: PLACE_LABEL_BASE_FILTERS['places-label-secondary'] as unknown as never,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5.5, 10.2, 9.5, 11.8],
          'text-offset': [0, 1.08],
          'text-anchor': 'top',
          'text-max-width': 8.5,
          'text-padding': ['interpolate', ['linear'], ['zoom'], 5.5, 8, 9.5, 5],
          'symbol-sort-key': ['get', 'sortKey'],
          'text-optional': false,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 1.5,
          'text-halo-blur': 0.25,
          'text-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5.5,
            ['case', ['==', ['get', 'dimmed'], 1], 0.22, 0.28],
            6.5,
            ['case', ['==', ['get', 'dimmed'], 1], 0.64, 0.84],
          ],
        },
      },
      // Tier 1: Major Landmarks, Highlighted Places & Filtered Subsets
      {
        id: 'places-label-major',
        type: 'symbol',
        source: 'biblical-places',
        filter: PLACE_LABEL_BASE_FILTERS['places-label-major'] as unknown as never,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            ['case', ['==', ['get', 'isHighlighted'], 1], 12.2, 11.2],
            8,
            ['case', ['==', ['get', 'isHighlighted'], 1], 13.8, 12.8],
          ],
          'text-offset': [0, 1.12],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-padding': ['interpolate', ['linear'], ['zoom'], 4, 10, 8, 6],
          'symbol-sort-key': ['get', 'sortKey'],
          'text-optional': false,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 1.9,
          'text-halo-blur': 0.2,
          'text-opacity': [
            'case',
            ['==', ['get', 'dimmed'], 1],
            0.7,
            ['==', ['get', 'isHighlighted'], 1],
            1,
            0.94,
          ],
        },
      },
      // --- TOP Z-INDEX: Selected Place Halo, Ring, Marker & Label sit strictly above every other pin & label ---
      {
        id: 'places-selected-halo',
        type: 'circle',
        source: 'biblical-places',
        filter: ['==', ['get', 'isSelected'], 1],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 15, 9, 20.5],
          'circle-color': colors.primary,
          'circle-opacity': 0.3,
          'circle-stroke-width': 2.2,
          'circle-stroke-color': colors.text,
          'circle-stroke-opacity': 0.85,
        },
      },
      {
        id: 'places-selected-stack-ring',
        type: 'circle',
        source: 'biblical-places',
        filter: ['all', ['==', ['get', 'isSelected'], 1], ['>', ['get', 'stackCount'], 1]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 11.8, 8, 14.0],
          'circle-color': 'rgba(0, 0, 0, 0)',
          'circle-stroke-width': 1.6,
          'circle-stroke-color': colors.text,
          'circle-stroke-opacity': 0.78,
        },
      },
      {
        id: 'places-selected-circle',
        type: 'circle',
        source: 'biblical-places',
        filter: ['==', ['get', 'isSelected'], 1],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 8.5, 8, 10.5],
          'circle-color': [
            'match',
            ['get', 'category'],
            'city',
            colors.categoryColors.city,
            'region',
            colors.categoryColors.region,
            'mountain',
            colors.categoryColors.mountain,
            'water',
            colors.categoryColors.water,
            'landmark',
            colors.categoryColors.landmark,
            'island',
            colors.categoryColors.island,
            colors.categoryColors.other,
          ],
          'circle-opacity': 1,
          'circle-stroke-width': 2.6,
          'circle-stroke-color': colors.text,
          'circle-stroke-opacity': 1,
        },
      },
      // Tier 0: Selected Place Label (strictly highest z-index, never dropped by collision)
      {
        id: 'places-label-selected',
        type: 'symbol',
        source: 'biblical-places',
        filter: PLACE_LABEL_BASE_FILTERS['places-label-selected'] as unknown as never,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13.2, 8, 14.8],
          'text-offset': [0, 1.25],
          'text-anchor': 'top',
          'text-max-width': 11,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 2.3,
          'text-halo-blur': 0.2,
          'text-opacity': 1,
        },
      },
    ],
  }
}

export const BibleAtlasCanvas = forwardRef<BibleAtlasCanvasHandle, BibleAtlasCanvasProps>(
  function BibleAtlasCanvas(
    {
      places,
      selectedPlaceId,
      highlightedPlaceIds,
      showModernOverlay,
      terrain3d,
      hasRightOverlay = false,
      initialCamera,
      onSelectPlace,
      onCameraChange,
      className,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<MapLibreMap | null>(null)
    const [canvasContainer, setCanvasContainer] = useState<HTMLElement | null>(null)
    const calloutPressRef = useRef<{ x: number; y: number } | null>(null)
    const onSelectPlaceRef = useRef(onSelectPlace)
    const onCameraChangeRef = useRef(onCameraChange)
    const expansionRef = useRef<ExpansionState | null>(null)
    const prevSelectedPlaceIdRef = useRef<string | null>(selectedPlaceId)
    const isPointerInOverlayRef = useRef(false)
    const hoverCloseTimerRef = useRef<number | null>(null)
    const calloutFilterKeyRef = useRef<string>('')
    const calloutRafRef = useRef<number>(0)
    const [expandedOverlay, setExpandedOverlay] = useState<ExpandedOverlay | null>(null)
    const [hoveredPlace, setHoveredPlace] = useState<{
      id: string
      name: string
      category: AtlasFeatureCategory
      x: number
      y: number
    } | null>(null)
    const siteStackIndex = useMemo(() => computeSiteStacks(places), [places])
    const latestDataRef = useRef({
      places,
      siteStackIndex,
      selectedPlaceId,
      highlightedPlaceIds,
      showModernOverlay,
      terrain3d,
      hasRightOverlay,
    })

    const cancelHoverClose = useCallback(() => {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current)
        hoverCloseTimerRef.current = null
      }
    }, [])

    const syncExpandedLabelFilter = useCallback(
      (map: MapLibreMap, suppressStackIds: readonly string[]) => {
        const nextKey = suppressStackIds.join('|')
        if (nextKey === calloutFilterKeyRef.current) return
        calloutFilterKeyRef.current = nextKey
        for (const layerId of PLACE_LABEL_LAYERS) {
          if (!map.getLayer(layerId)) continue
          const baseFilter = PLACE_LABEL_BASE_FILTERS[layerId]
          if (suppressStackIds.length === 0) {
            map.setFilter(layerId, baseFilter as unknown as never)
          } else {
            map.setFilter(layerId, [
              'all',
              baseFilter,
              ['!', ['in', ['get', 'stackId'], ['literal', suppressStackIds]]],
            ] as unknown as never)
          }
        }
      },
      [],
    )

    const refreshOverlayNow = useCallback(() => {
      const map = mapRef.current
      if (!map) return
      const {
        siteStackIndex: curStackIndex,
        selectedPlaceId: curSelected,
        highlightedPlaceIds: curHighlights,
        hasRightOverlay: curRightOverlay,
      } = latestDataRef.current
      const rightInset = getDesktopRightInset(map.getContainer().clientWidth, curRightOverlay)
      const next = computeExpandedOverlay(
        map,
        expansionRef.current,
        curStackIndex,
        curSelected,
        curHighlights,
        rightInset,
      )
      // Auto-drop stale tap-overlap once pins separate on zoom-in
      if (!next && expansionRef.current?.kind === 'tap-overlap') {
        expansionRef.current = null
      }
      syncExpandedLabelFilter(map, next ? next.suppressStackIds : [])
      setExpandedOverlay(next)
    }, [syncExpandedLabelFilter])

    const scheduleRefreshOverlay = useCallback(() => {
      if (calloutRafRef.current) return
      calloutRafRef.current = window.requestAnimationFrame(() => {
        calloutRafRef.current = 0
        refreshOverlayNow()
      })
    }, [refreshOverlayNow])

    const scheduleHoverClose = useCallback(
      (delayMs = 260) => {
        cancelHoverClose()
        hoverCloseTimerRef.current = window.setTimeout(() => {
          hoverCloseTimerRef.current = null
          if (isPointerInOverlayRef.current) return
          if (expansionRef.current && !expansionRef.current.locked) {
            expansionRef.current = null
            scheduleRefreshOverlay()
          }
        }, delayMs)
      },
      [cancelHoverClose, scheduleRefreshOverlay],
    )

    const dismissExpansion = useCallback(() => {
      cancelHoverClose()
      isPointerInOverlayRef.current = false
      if (expansionRef.current) {
        expansionRef.current = null
        scheduleRefreshOverlay()
      }
    }, [cancelHoverClose, scheduleRefreshOverlay])

    useEffect(() => {
      onSelectPlaceRef.current = onSelectPlace
      onCameraChangeRef.current = onCameraChange
      latestDataRef.current = {
        places,
        siteStackIndex,
        selectedPlaceId,
        highlightedPlaceIds,
        showModernOverlay,
        terrain3d,
        hasRightOverlay,
      }
    }, [
      places,
      siteStackIndex,
      selectedPlaceId,
      highlightedPlaceIds,
      showModernOverlay,
      terrain3d,
      hasRightOverlay,
      onSelectPlace,
      onCameraChange,
    ])

    const readCamera = (): AtlasCameraState | null => {
      const map = mapRef.current
      if (!map) return null
      const c = map.getCenter()
      return {
        lng: Number(c.lng.toFixed(4)),
        lat: Number(c.lat.toFixed(4)),
        zoom: Number(map.getZoom().toFixed(2)),
        pitch: Math.round(map.getPitch()),
      }
    }

    const buildCurrentPlacesGeoJson = (): FeatureCollection => {
      const {
        siteStackIndex: curStackIndex,
        selectedPlaceId: curSelected,
        highlightedPlaceIds: curHighlights,
      } = latestDataRef.current
      return buildPlacesGeoJson(curStackIndex.stacks, curSelected, curHighlights)
    }

    const syncPlacesSource = (map: MapLibreMap) => {
      const placesSrc = map.getSource('biblical-places') as GeoJSONSource | undefined
      if (placesSrc) {
        placesSrc.setData(buildCurrentPlacesGeoJson())
      }
    }

    const applyTerrainMode = (map: MapLibreMap, enabled: boolean, animatePitch: boolean) => {
      if (!map.getSource('aws-terrarium')) return
      if (enabled) {
        map.setTerrain({ source: 'aws-terrarium', exaggeration: 1.75 })
        if (animatePitch && map.getPitch() < 35) {
          map.easeTo({ pitch: 48, duration: 550 })
        }
      } else {
        map.setTerrain(null)
        if (animatePitch && map.getPitch() > 2) {
          map.easeTo({ pitch: 0, duration: 420 })
        }
      }
    }

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        mapRef.current?.zoomIn({ duration: 240 })
      },
      zoomOut: () => {
        mapRef.current?.zoomOut({ duration: 240 })
      },
      flyToPlace: (lng: number, lat: number, zoom?: number) => {
        const map = mapRef.current
        if (!map) return
        const targetZoom = zoom ?? Math.max(map.getZoom(), 7.8)
        const rightInset = getDesktopRightInset(map.getContainer().clientWidth, true)
        map.flyTo({
          center: [lng, lat],
          zoom: targetZoom,
          offset: rightInset > 0 ? [-rightInset / 2, 0] : [0, 0],
          duration: 680,
          essential: true,
        })
      },
      fitCoordinates: (
        coords: ReadonlyArray<[number, number]>,
        options?: { expectInspector?: boolean },
      ) => {
        const map = mapRef.current
        if (!map || coords.length === 0) return
        const rightInset = getDesktopRightInset(
          map.getContainer().clientWidth,
          options?.expectInspector ?? latestDataRef.current.hasRightOverlay,
        )
        if (coords.length === 1) {
          map.flyTo({
            center: coords[0],
            zoom: 7.5,
            offset: rightInset > 0 ? [-rightInset / 2, 0] : [0, 0],
            duration: 600,
          })
          return
        }
        const bounds = new LngLatBounds(coords[0], coords[0])
        for (const pt of coords) bounds.extend(pt)
        map.fitBounds(bounds, {
          padding: { top: 72, bottom: 72, left: 56, right: 56 + rightInset },
          maxZoom: 9.2,
          duration: 680,
        })
      },
      resetView: () => {
        mapRef.current?.flyTo({
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          pitch: 0,
          bearing: 0,
          duration: 650,
        })
      },
      getCamera: () => readCamera(),
    }))

    // Initialize MapLibre instance once
    useEffect(() => {
      const container = containerRef.current
      if (!container) return

      const startCam = initialCamera
      const initialColors = readAtlasThemeColors()

      const map = new MapLibreMap({
        container,
        style: buildBiblicalAtlasStyle(
          initialColors,
          latestDataRef.current.showModernOverlay,
          buildCurrentPlacesGeoJson(),
        ),
        center: startCam ? [startCam.lng, startCam.lat] : DEFAULT_CENTER,
        zoom: startCam ? startCam.zoom : DEFAULT_ZOOM,
        pitch: startCam ? startCam.pitch : 0,
        minZoom: 2.8,
        maxZoom: 13.5,
        attributionControl: false,
      })
      mapRef.current = map
      setCanvasContainer(map.getCanvasContainer())

      const onStyleReady = () => {
        calloutFilterKeyRef.current = ''
        syncPlacesSource(map)
        applyTerrainMode(map, latestDataRef.current.terrain3d, false)
        scheduleRefreshOverlay()
      }

      map.on('style.load', onStyleReady)
      map.on('load', onStyleReady)
      if (map.isStyleLoaded()) {
        onStyleReady()
      }

      // Keep expanded leader-line callouts synced 1:1 with the map during pan, zoom, and pitch
      map.on('move', scheduleRefreshOverlay)
      map.on('movestart', () => setHoveredPlace(null))
      map.on('dragstart', () => {
        if (expansionRef.current && !expansionRef.current.locked) {
          cancelHoverClose()
          expansionRef.current = null
          scheduleRefreshOverlay()
        }
      })
      map.on('resize', scheduleRefreshOverlay)

      // Unified click handler with generous 14px tap bounding box for mobile thumb ergonomics.
      // Tapping a multi-site (+N) stack or overlapping markers locks open the leader-line expansion.
      map.on('click', (e: MapMouseEvent) => {
        const hitPad = 14
        const bbox: [[number, number], [number, number]] = [
          [e.point.x - hitPad, e.point.y - hitPad],
          [e.point.x + hitPad, e.point.y + hitPad],
        ]
        const hits = map.queryRenderedFeatures(bbox, {
          layers: [...INTERACTIVE_HIT_LAYERS],
        })
        if (hits.length === 0) {
          dismissExpansion()
          onSelectPlaceRef.current(null)
          return
        }

        const hitByStack = new Map<
          string,
          { stackId: string; repId: string; stackCount: number; dist: number }
        >()
        for (const feat of hits) {
          const stackId = feat.properties?.stackId
          const repId = feat.properties?.id
          const stackCount = Number(feat.properties?.stackCount ?? 1)
          if (typeof stackId !== 'string' || typeof repId !== 'string') continue
          let dist = hitPad
          if (feat.geometry.type === 'Point') {
            const [lng, lat] = feat.geometry.coordinates as [number, number]
            const pt = map.project([lng, lat])
            dist = Math.hypot(pt.x - e.point.x, pt.y - e.point.y)
          }
          const prev = hitByStack.get(stackId)
          if (!prev || dist < prev.dist) {
            hitByStack.set(stackId, { stackId, repId, stackCount, dist })
          }
        }

        const ranked = Array.from(hitByStack.values()).sort((a, b) => a.dist - b.dist)
        const closest = ranked[0]
        if (!closest) return

        const overlappingStacks = ranked.filter((item) => item.dist <= 20)
        cancelHoverClose()

        if (overlappingStacks.length >= 2) {
          expansionRef.current = {
            kind: 'tap-overlap',
            stackIds: overlappingStacks.map((s) => s.stackId),
            locked: true,
          }
          scheduleRefreshOverlay()
        } else if (closest.stackCount > 1) {
          expansionRef.current = {
            kind: 'stack',
            stackId: closest.stackId,
            locked: true,
          }
          scheduleRefreshOverlay()
        } else if (expansionRef.current) {
          expansionRef.current = null
          scheduleRefreshOverlay()
        }

        onSelectPlaceRef.current(closest.repId)
      })

      const setPointer = () => {
        map.getCanvas().style.cursor = 'pointer'
      }
      const clearPointer = () => {
        map.getCanvas().style.cursor = ''
      }
      for (const layerId of INTERACTIVE_HIT_LAYERS) {
        map.on('mouseenter', layerId, setPointer)
        map.on('mouseleave', layerId, clearPointer)
      }

      const handleFeatureHover = (
        feat: GeoJSON.Feature | undefined,
        allowSingleHoverPill: boolean,
      ) => {
        if (!feat || feat.geometry.type !== 'Point') {
          if (allowSingleHoverPill) setHoveredPlace(null)
          return
        }
        const stackId = feat.properties?.stackId
        const id = feat.properties?.id
        const rawName = feat.properties?.rawName ?? feat.properties?.name
        const category = feat.properties?.category as AtlasFeatureCategory | undefined
        const stackCount = Number(feat.properties?.stackCount ?? 1)
        if (
          typeof stackId !== 'string' ||
          typeof id !== 'string' ||
          typeof rawName !== 'string' ||
          !category
        ) {
          if (allowSingleHoverPill) setHoveredPlace(null)
          return
        }

        if (stackCount > 1) {
          setHoveredPlace(null)
          cancelHoverClose()
          const cur = expansionRef.current
          if (!cur || !cur.locked) {
            if (cur?.kind !== 'stack' || cur.stackId !== stackId) {
              expansionRef.current = { kind: 'stack', stackId, locked: false }
              scheduleRefreshOverlay()
            }
          }
          return
        }

        if (!allowSingleHoverPill) return
        const [lng, lat] = feat.geometry.coordinates as [number, number]
        const pt = map.project([lng, lat])
        setHoveredPlace((prev) =>
          prev && prev.id === id && Math.hypot(prev.x - pt.x, prev.y - pt.y) < 1
            ? prev
            : { id, name: rawName, category, x: pt.x, y: pt.y },
        )
      }

      // Hovering a multi-site (+N) marker or label previews its leader-line expansion;
      // hovering a single marker shows an instant hover pill so unlabeled pins stay discoverable.
      for (const layerId of INTERACTIVE_MARKER_LAYERS) {
        map.on('mousemove', layerId, (e) => {
          handleFeatureHover(e.features?.[0], true)
        })
        map.on('mouseleave', layerId, () => {
          setHoveredPlace(null)
          if (expansionRef.current && !expansionRef.current.locked) {
            scheduleHoverClose(280)
          }
        })
      }
      for (const layerId of PLACE_LABEL_LAYERS) {
        map.on('mousemove', layerId, (e) => {
          handleFeatureHover(e.features?.[0], false)
        })
        map.on('mouseleave', layerId, () => {
          if (expansionRef.current && !expansionRef.current.locked) {
            scheduleHoverClose(280)
          }
        })
      }

      map.on('moveend', () => {
        const cam = readCamera()
        if (cam) onCameraChangeRef.current?.(cam)
      })

      const ro = new ResizeObserver(() => {
        map.resize()
      })
      ro.observe(container)

      // Live-update cartographic palette whenever Devo theme or light/dark mode changes
      const mo = new MutationObserver(() => {
        const nextColors = readAtlasThemeColors()
        map.setStyle(
          buildBiblicalAtlasStyle(
            nextColors,
            latestDataRef.current.showModernOverlay,
            buildCurrentPlacesGeoJson(),
          ),
        )
        if (map.isStyleLoaded()) {
          onStyleReady()
        }
      })
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-color-theme'],
      })

      return () => {
        cancelHoverClose()
        if (calloutRafRef.current) {
          window.cancelAnimationFrame(calloutRafRef.current)
          calloutRafRef.current = 0
        }
        ro.disconnect()
        mo.disconnect()
        setCanvasContainer(null)
        map.remove()
        mapRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- map initializes once; updates flow through imperative effects
    }, [])

    // Sync GeoJSON data & expanded overlay whenever places, selection, overlay state, or highlights change
    useEffect(() => {
      const map = mapRef.current
      if (!map) return
      if (selectedPlaceId !== prevSelectedPlaceIdRef.current) {
        prevSelectedPlaceIdRef.current = selectedPlaceId
        const cur = expansionRef.current
        if (cur) {
          const belongsToExpansion =
            selectedPlaceId !== null &&
            (cur.kind === 'stack'
              ? Boolean(
                  siteStackIndex.stackById
                    .get(cur.stackId)
                    ?.members.some((m) => m.id === selectedPlaceId),
                )
              : cur.stackIds.some((sid) =>
                  siteStackIndex.stackById
                    .get(sid)
                    ?.members.some((m) => m.id === selectedPlaceId),
                ))
          if (!belongsToExpansion) {
            cancelHoverClose()
            isPointerInOverlayRef.current = false
            expansionRef.current = null
          }
        }
      }
      syncPlacesSource(map)
      scheduleRefreshOverlay()
    }, [
      siteStackIndex,
      selectedPlaceId,
      highlightedPlaceIds,
      hasRightOverlay,
      cancelHoverClose,
      scheduleRefreshOverlay,
    ])

    // Toggle modern country borders & city labels cleanly without reloading style
    useEffect(() => {
      const map = mapRef.current
      if (!map) return
      const vis = showModernOverlay ? 'visible' : 'none'
      for (const id of ['modern-boundary', 'modern-place-country', 'modern-place-city']) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', vis)
        }
      }
    }, [showModernOverlay])

    // Toggle 3D Terrarium elevation & camera pitch
    useEffect(() => {
      const map = mapRef.current
      if (!map) return
      applyTerrainMode(map, terrain3d, true)
    }, [terrain3d])

    return (
      <div className={cn('relative touch-none overflow-hidden', className)}>
        <div
          ref={containerRef}
          className="bible-atlas-map h-full w-full"
          aria-label="Interactive Biblical Atlas map"
        />

        {/* Instant hover pill for any single hovered marker (only when not already selected or expanded) */}
        {canvasContainer &&
          hoveredPlace &&
          hoveredPlace.id !== selectedPlaceId &&
          !expandedOverlay &&
          createPortal(
            <div
              aria-hidden="true"
              style={{
                left: `${hoveredPlace.x}px`,
                top: `${hoveredPlace.y}px`,
              }}
              className="pointer-events-none absolute z-[7] inline-flex -translate-x-1/2 -translate-y-[calc(100%+11px)] items-center gap-1.5 whitespace-nowrap rounded-full border border-border/85 bg-popover/96 px-2.5 py-1 text-[11px] font-medium text-popover-foreground shadow-md backdrop-blur-xs"
            >
              <span
                className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  ATLAS_CATEGORY_DOT_CLASS[hoveredPlace.category],
                )}
              />
              <span>{hoveredPlace.name}</span>
            </div>,
            canvasContainer,
          )}

        {/* Expanded multi-site overlay inside MapLibre's canvas container so pinch-zoom & drag-pan work smoothly */}
        {canvasContainer &&
          expandedOverlay?.mode === 'radial' &&
          createPortal(
            <>
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
              >
                {expandedOverlay.items.map((c) => (
                  <g key={c.id}>
                    <line
                      x1={c.pinX}
                      y1={c.pinY}
                      x2={c.labelX}
                      y2={c.labelY}
                      stroke="var(--background)"
                      strokeOpacity={0.78}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                    <line
                      x1={c.pinX}
                      y1={c.pinY}
                      x2={c.labelX}
                      y2={c.labelY}
                      stroke={c.isSelected ? 'var(--primary)' : 'var(--foreground)'}
                      strokeOpacity={c.isSelected ? 0.95 : 0.58}
                      strokeWidth={c.isSelected ? 1.8 : 1.2}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={c.pinX}
                      cy={c.pinY}
                      r={c.isSelected ? 3.2 : 2.3}
                      fill={c.isSelected ? 'var(--primary)' : 'var(--foreground)'}
                      fillOpacity={c.isSelected ? 0.95 : 0.7}
                    />
                  </g>
                ))}
              </svg>

              <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
                {expandedOverlay.items.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={c.isSelected}
                    onMouseEnter={() => {
                      isPointerInOverlayRef.current = true
                      cancelHoverClose()
                    }}
                    onMouseLeave={() => {
                      isPointerInOverlayRef.current = false
                      if (expansionRef.current && !expansionRef.current.locked) {
                        scheduleHoverClose(220)
                      }
                    }}
                    onPointerDown={(e) => {
                      calloutPressRef.current = { x: e.clientX, y: e.clientY }
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      const press = calloutPressRef.current
                      calloutPressRef.current = null
                      if (
                        press &&
                        e.detail > 0 &&
                        Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6
                      ) {
                        return
                      }
                      if (expansionRef.current && !expansionRef.current.locked) {
                        expansionRef.current = { ...expansionRef.current, locked: true }
                      }
                      onSelectPlaceRef.current(c.id)
                    }}
                    style={{
                      left: `${c.labelX}px`,
                      top: `${c.labelY}px`,
                    }}
                    className={cn(
                      'pointer-events-auto absolute inline-flex min-h-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      c.isSelected
                        ? 'z-10 border-primary bg-primary text-primary-foreground shadow-md'
                        : c.isHighlighted
                          ? 'border-primary/45 bg-card/95 text-foreground hover:border-primary hover:bg-card'
                          : 'border-border/85 bg-card/92 text-foreground hover:border-primary/60 hover:bg-card',
                    )}
                  >
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        c.isSelected
                          ? 'bg-primary-foreground'
                          : ATLAS_CATEGORY_DOT_CLASS[c.category],
                      )}
                      aria-hidden="true"
                    />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </>,
            canvasContainer,
          )}

        {/* Anchored leader-line scrollable card for large shared sites (9+ sites, e.g. Jerusalem).
            Rendered outside MapLibre's canvasContainer so desktop wheel & touch scrolling scroll
            the list natively without MapLibre's wheel/drag listeners intercepting it. */}
        {expandedOverlay?.mode === 'card' && (
          <>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
            >
              <line
                x1={expandedOverlay.pinX}
                y1={expandedOverlay.pinY}
                x2={expandedOverlay.anchorX}
                y2={expandedOverlay.anchorY}
                stroke="var(--background)"
                strokeOpacity={0.82}
                strokeWidth={3.5}
                strokeLinecap="round"
              />
              <line
                x1={expandedOverlay.pinX}
                y1={expandedOverlay.pinY}
                x2={expandedOverlay.anchorX}
                y2={expandedOverlay.anchorY}
                stroke="var(--primary)"
                strokeOpacity={0.88}
                strokeWidth={1.75}
                strokeLinecap="round"
              />
              <circle
                cx={expandedOverlay.pinX}
                cy={expandedOverlay.pinY}
                r={3.5}
                fill="var(--primary)"
              />
              <circle
                cx={expandedOverlay.anchorX}
                cy={expandedOverlay.anchorY}
                r={3}
                fill="var(--primary)"
              />
            </svg>

            <div
              style={{
                left: `${expandedOverlay.cardX}px`,
                top: `${expandedOverlay.cardY}px`,
                width: `${expandedOverlay.cardW}px`,
              }}
              onMouseEnter={() => {
                isPointerInOverlayRef.current = true
                cancelHoverClose()
              }}
              onMouseLeave={() => {
                isPointerInOverlayRef.current = false
                if (expansionRef.current && !expansionRef.current.locked) {
                  scheduleHoverClose(220)
                }
              }}
              className="pointer-events-auto absolute z-[7] overflow-hidden rounded-xl border border-border/85 bg-card/96 shadow-lg backdrop-blur-md"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-2.5 py-1.5">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {expandedOverlay.items.length} sites here
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    dismissExpansion()
                  }}
                  aria-label="Close site list"
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="max-h-60 touch-pan-y overflow-y-auto overscroll-contain p-1">
                {expandedOverlay.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.isSelected}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (expansionRef.current && !expansionRef.current.locked) {
                        expansionRef.current = { ...expansionRef.current, locked: true }
                      }
                      onSelectPlaceRef.current(item.id)
                    }}
                    className={cn(
                      'flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      item.isSelected
                        ? 'bg-primary font-medium text-primary-foreground'
                        : 'text-foreground hover:bg-accent',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          item.isSelected
                            ? 'bg-primary-foreground'
                            : ATLAS_CATEGORY_DOT_CLASS[item.category],
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    {item.eventCount > 0 && (
                      <span
                        className={cn(
                          'shrink-0 text-[10px] tabular-nums',
                          item.isSelected
                            ? 'text-primary-foreground/80'
                            : 'text-muted-foreground',
                        )}
                      >
                        {item.eventCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    )
  },
)

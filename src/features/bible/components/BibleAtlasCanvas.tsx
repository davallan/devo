import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import type { FeatureCollection } from 'geojson'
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

interface OverlapCalloutItem {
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

interface ProjectedPlacePoint {
  place: AtlasPlace
  x: number
  y: number
  prominence: number
  isSelected: boolean
  isHighlighted: boolean
}

/**
 * Detects clusters of overlapping pins in screen space and lays out non-crossing
 * radial callout labels with leader lines so every overlapping biblical site can be
 * differentiated and clicked directly.
 */
function computeOverlapCallouts(
  map: MapLibreMap,
  places: readonly AtlasPlace[],
  selectedPlaceId: string | null,
  highlightedPlaceIds: ReadonlySet<string> | null | undefined,
  pinnedClusterIds: ReadonlySet<string>,
  rightInset: number,
): OverlapCalloutItem[] {
  const container = map.getContainer()
  const width = container.clientWidth
  const height = container.clientHeight
  if (width < 120 || height < 120) return []

  const zoom = map.getZoom()
  const hasHighlight = Boolean(highlightedPlaceIds && highlightedPlaceIds.size >= 2)
  const hasPinned = pinnedClusterIds.size >= 2

  // Only show leader-line callouts when the user taps an overlapping cluster or focuses
  // a person/event with overlapping locations — never auto-explode pills across the map.
  if (!hasHighlight && !hasPinned) return []

  const pad = 24
  const projected: ProjectedPlacePoint[] = []
  for (const place of places) {
    const pt = map.project([place.lng, place.lat])
    if (pt.x < -pad || pt.x > width + pad || pt.y < -pad || pt.y > height + pad) continue
    const isSelected = place.id === selectedPlaceId
    const isHighlighted = Boolean(highlightedPlaceIds?.has(place.id))
    projected.push({
      place,
      x: pt.x,
      y: pt.y,
      prominence: place.events.length * 12 + Math.min(250, place.refs),
      isSelected,
      isHighlighted,
    })
  }

  if (projected.length < 2) return []

  const buildClusters = (
    items: readonly ProjectedPlacePoint[],
    thresholdPx: number,
  ): ProjectedPlacePoint[][] => {
    const n = items.length
    if (n < 2) return []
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
    const threshSq = thresholdPx * thresholdPx
    for (let i = 0; i < n; i += 1) {
      const a = items[i]!
      for (let j = i + 1; j < n; j += 1) {
        const b = items[j]!
        const dx = a.x - b.x
        const dy = a.y - b.y
        if (dx * dx + dy * dy <= threshSq) {
          union(i, j)
        }
      }
    }
    const groups = new Map<number, ProjectedPlacePoint[]>()
    for (let i = 0; i < n; i += 1) {
      const r = find(i)
      const list = groups.get(r)
      if (list) list.push(items[i]!)
      else groups.set(r, [items[i]!])
    }
    return Array.from(groups.values()).filter((g) => g.length >= 2)
  }

  let candidateClusters: ProjectedPlacePoint[][] = []

  if (hasHighlight && zoom >= 4.2) {
    const activeItems = projected.filter((p) => p.isHighlighted || p.isSelected)
    candidateClusters = buildClusters(activeItems, 30)
  }

  if (hasPinned) {
    const pinnedItems = projected.filter((p) => pinnedClusterIds.has(p.place.id))
    const pinnedClusters = buildClusters(pinnedItems, 44)
    const alreadyIds = new Set(candidateClusters.flat().map((p) => p.place.id))
    for (const c of pinnedClusters) {
      if (!c.some((p) => alreadyIds.has(p.place.id))) {
        candidateClusters.push(c)
      }
    }
  }

  if (candidateClusters.length === 0) return []

  // Prioritize clusters containing the selected/highlighted place, then highest prominence
  candidateClusters.sort((a, b) => {
    const aSel = a.some((p) => p.isSelected) ? 1 : 0
    const bSel = b.some((p) => p.isSelected) ? 1 : 0
    if (aSel !== bSel) return bSel - aSel
    const aProm = a.reduce((s, p) => s + p.prominence, 0)
    const bProm = b.reduce((s, p) => s + p.prominence, 0)
    return bProm - aProm
  })

  const callouts: OverlapCalloutItem[] = []
  const MAX_TOTAL_CALLOUTS = 20

  for (const rawCluster of candidateClusters) {
    if (callouts.length >= MAX_TOTAL_CALLOUTS) break

    // Keep at most 8 highest-priority sites per cluster so the radial fan stays legible
    const cluster = [...rawCluster]
      .sort(
        (a, b) =>
          (b.isSelected ? 1 : 0) - (a.isSelected ? 1 : 0) ||
          (b.isHighlighted ? 1 : 0) - (a.isHighlighted ? 1 : 0) ||
          b.prominence - a.prominence ||
          a.place.name.localeCompare(b.place.name),
      )
      .slice(0, Math.min(8, MAX_TOTAL_CALLOUTS - callouts.length))

    if (cluster.length < 2) continue

    const cx = cluster.reduce((sum, p) => sum + p.x, 0) / cluster.length
    const cy = cluster.reduce((sum, p) => sum + p.y, 0) / cluster.length

    // Sort by natural polar angle around centroid so leader lines never cross
    const ordered = cluster
      .map((item) => {
        const dx = item.x - cx
        const dy = item.y - cy
        const hasOffset = Math.hypot(dx, dy) > 0.5
        return {
          item,
          angle: hasOffset ? Math.atan2(dy, dx) : 0,
        }
      })
      .sort((a, b) => a.angle - b.angle || a.item.place.id.localeCompare(b.item.place.id))

    const k = ordered.length
    const baseRadius = 46 + Math.min(34, (k - 2) * 8)
    const rx = baseRadius * 1.38
    const ry = baseRadius * 0.94
    const startAngle = k === 2 ? -Math.PI * 0.22 : -Math.PI * 0.5

    for (let i = 0; i < k; i += 1) {
      const { item } = ordered[i]!
      const theta = startAngle + (i / k) * Math.PI * 2
      callouts.push({
        id: item.place.id,
        name: item.place.name,
        category: item.place.category,
        pinX: item.x,
        pinY: item.y,
        labelX: cx + Math.cos(theta) * rx,
        labelY: cy + Math.sin(theta) * ry,
        isSelected: item.isSelected,
        isHighlighted: item.isHighlighted,
      })
    }
  }

  // Light label-box repulsion pass so adjacent clusters' labels never collide
  const marginX = 56
  const marginTop = 104
  const marginBottom = 64
  const boxW = 98
  const boxH = 28

  for (let iter = 0; iter < 4; iter += 1) {
    for (let i = 0; i < callouts.length; i += 1) {
      const a = callouts[i]!
      for (let j = i + 1; j < callouts.length; j += 1) {
        const b = callouts[j]!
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
      const maxLabelX = Math.max(marginX, width - marginX - rightInset)
      a.labelX = Math.max(marginX, Math.min(maxLabelX, a.labelX))
      a.labelY = Math.max(marginTop, Math.min(height - marginBottom, a.labelY))
    }
  }

  return callouts
}

function buildPlacesGeoJson(
  places: readonly AtlasPlace[],
  selectedPlaceId: string | null,
  highlightedPlaceIds?: ReadonlySet<string> | null,
): FeatureCollection {
  const hasHighlight = Boolean(highlightedPlaceIds && highlightedPlaceIds.size > 0)
  // When the user filters to a smaller subset (e.g. Mountains, Islands, a Book, or an Era),
  // promote those matching places into Tier 1 so their labels appear immediately at any zoom.
  const isSparseFilteredView = places.length > 0 && places.length <= 180

  return {
    type: 'FeatureCollection',
    features: places.map((place) => {
      const prominence = place.events.length * 12 + Math.min(250, place.refs)
      const isSelected = place.id === selectedPlaceId
      const isHighlighted = Boolean(highlightedPlaceIds?.has(place.id))
      const labelTier = isSelected
        ? 0
        : isHighlighted || isSparseFilteredView || (!place.isDirectoryOnly && prominence >= 35)
          ? 1
          : !place.isDirectoryOnly
            ? 2
            : 3
      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [place.lng, place.lat],
        },
        properties: {
          id: place.id,
          name: place.name,
          category: place.category,
          eventCount: place.events.length,
          refs: place.refs,
          prominence,
          isMinor: place.isDirectoryOnly ? 1 : 0,
          labelTier,
          sortKey: isSelected
            ? -100000
            : isHighlighted
              ? -50000 - prominence
              : place.isDirectoryOnly
                ? 5000 - prominence
                : -prominence,
          isSelected: isSelected ? 1 : 0,
          isHighlighted: isHighlighted ? 1 : 0,
          dimmed: hasHighlight && !isHighlighted && !isSelected ? 1 : 0,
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

const PLACE_LABEL_BASE_FILTERS = {
  'places-label-selected': ['==', ['get', 'labelTier'], 0],
  'places-label-major': ['==', ['get', 'labelTier'], 1],
  'places-label-secondary': ['==', ['get', 'labelTier'], 2],
  'places-label-minor': ['==', ['get', 'labelTier'], 3],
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
      // Halo for Person / Event Associated Locations
      {
        id: 'places-highlight-halo',
        type: 'circle',
        source: 'biblical-places',
        filter: ['==', ['get', 'isHighlighted'], 1],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 11, 9, 15],
          'circle-color': colors.primary,
          'circle-opacity': 0.24,
          'circle-stroke-width': 1.6,
          'circle-stroke-color': colors.primary,
          'circle-stroke-opacity': 0.72,
        },
      },
      // Selected Place Halo
      {
        id: 'places-selected-halo',
        type: 'circle',
        source: 'biblical-places',
        filter: ['==', ['get', 'isSelected'], 1],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 14.5, 9, 20],
          'circle-color': colors.primary,
          'circle-opacity': 0.3,
          'circle-stroke-width': 2.2,
          'circle-stroke-color': colors.text,
          'circle-stroke-opacity': 0.85,
        },
      },
      // Biblical Place Markers
      {
        id: 'places-circle',
        type: 'circle',
        source: 'biblical-places',
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            [
              'case',
              ['==', ['get', 'isSelected'], 1],
              8.5,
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
              ['==', ['get', 'isSelected'], 1],
              10.5,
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
              ['==', ['get', 'dimmed'], 1],
              0.16,
              ['==', ['get', 'isSelected'], 1],
              1,
              ['==', ['get', 'isHighlighted'], 1],
              1,
              ['==', ['get', 'isMinor'], 1],
              0.2,
              0.92,
            ],
            8.5,
            [
              'case',
              ['==', ['get', 'dimmed'], 1],
              0.18,
              ['==', ['get', 'isMinor'], 1],
              0.74,
              1,
            ],
          ],
          'circle-stroke-width': [
            'case',
            ['==', ['get', 'isSelected'], 1],
            2.6,
            ['==', ['get', 'isHighlighted'], 1],
            2.2,
            ['==', ['get', 'isMinor'], 1],
            1.1,
            1.8,
          ],
          'circle-stroke-color': [
            'case',
            ['==', ['get', 'isSelected'], 1],
            colors.text,
            colors.strokeSurface,
          ],
          'circle-stroke-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.25, 1],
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
            ['case', ['==', ['get', 'dimmed'], 1], 0.05, 0.18],
            8.4,
            ['case', ['==', ['get', 'dimmed'], 1], 0.12, 0.72],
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
            ['case', ['==', ['get', 'dimmed'], 1], 0.08, 0.28],
            6.5,
            ['case', ['==', ['get', 'dimmed'], 1], 0.14, 0.84],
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
            0.16,
            ['==', ['get', 'isHighlighted'], 1],
            1,
            0.94,
          ],
        },
      },
      // Tier 0: Selected Place (always visible on top, never dropped by collision)
      {
        id: 'places-label-selected',
        type: 'symbol',
        source: 'biblical-places',
        filter: PLACE_LABEL_BASE_FILTERS['places-label-selected'] as unknown as never,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13.2, 8, 14.8],
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-allow-overlap': true,
          'text-ignore-placement': false,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 2.2,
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
    const pinnedClusterIdsRef = useRef<Set<string>>(new Set())
    const calloutFilterKeyRef = useRef<string>('')
    const calloutRafRef = useRef<number>(0)
    const [callouts, setCallouts] = useState<OverlapCalloutItem[]>([])
    const [hoveredPlace, setHoveredPlace] = useState<{
      id: string
      name: string
      category: AtlasFeatureCategory
      x: number
      y: number
    } | null>(null)
    const latestDataRef = useRef({
      places,
      selectedPlaceId,
      highlightedPlaceIds,
      showModernOverlay,
      terrain3d,
      hasRightOverlay,
    })

    const syncCalloutLabelFilter = useCallback((map: MapLibreMap, items: readonly OverlapCalloutItem[]) => {
      const ids = items.map((c) => c.id)
      const nextKey = ids.join('|')
      if (nextKey === calloutFilterKeyRef.current) return
      calloutFilterKeyRef.current = nextKey
      for (const layerId of PLACE_LABEL_LAYERS) {
        if (!map.getLayer(layerId)) continue
        const baseFilter = PLACE_LABEL_BASE_FILTERS[layerId]
        if (ids.length === 0) {
          map.setFilter(layerId, baseFilter as unknown as never)
        } else {
          map.setFilter(layerId, [
            'all',
            baseFilter,
            ['!', ['in', ['get', 'id'], ['literal', ids]]],
          ] as unknown as never)
        }
      }
    }, [])

    const refreshCalloutsNow = useCallback(() => {
      const map = mapRef.current
      if (!map) return
      const {
        places: curPlaces,
        selectedPlaceId: curSelected,
        highlightedPlaceIds: curHighlights,
        hasRightOverlay: curRightOverlay,
      } = latestDataRef.current
      const rightInset = getDesktopRightInset(map.getContainer().clientWidth, curRightOverlay)
      const next = computeOverlapCallouts(
        map,
        curPlaces,
        curSelected,
        curHighlights,
        pinnedClusterIdsRef.current,
        rightInset,
      )
      // Automatically drop stale pinned clusters once pins separate on zoom-in
      if (pinnedClusterIdsRef.current.size > 0) {
        const nextIds = new Set(next.map((c) => c.id))
        const stillHasPinned = Array.from(pinnedClusterIdsRef.current).some((id) => nextIds.has(id))
        if (!stillHasPinned) {
          pinnedClusterIdsRef.current = new Set()
        }
      }
      syncCalloutLabelFilter(map, next)
      setCallouts(next)
    }, [syncCalloutLabelFilter])

    const scheduleRefreshCallouts = useCallback(() => {
      if (calloutRafRef.current) return
      calloutRafRef.current = window.requestAnimationFrame(() => {
        calloutRafRef.current = 0
        refreshCalloutsNow()
      })
    }, [refreshCalloutsNow])

    useEffect(() => {
      onSelectPlaceRef.current = onSelectPlace
      onCameraChangeRef.current = onCameraChange
      latestDataRef.current = {
        places,
        selectedPlaceId,
        highlightedPlaceIds,
        showModernOverlay,
        terrain3d,
        hasRightOverlay,
      }
    }, [
      places,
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
      const { places: curPlaces, selectedPlaceId: curSelected, highlightedPlaceIds: curHighlights } =
        latestDataRef.current
      return buildPlacesGeoJson(curPlaces, curSelected, curHighlights)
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
        scheduleRefreshCallouts()
      }

      map.on('style.load', onStyleReady)
      map.on('load', onStyleReady)
      if (map.isStyleLoaded()) {
        onStyleReady()
      }

      // Keep leader-line callouts synced 1:1 with the map during pan, zoom, and pitch
      map.on('move', scheduleRefreshCallouts)
      map.on('movestart', () => setHoveredPlace(null))
      map.on('resize', scheduleRefreshCallouts)

      // Unified click handler with generous 14px tap bounding box for mobile thumb ergonomics.
      // When multiple pins overlap under the tap, fan out clickable callout labels with leader lines.
      map.on('click', (e: MapMouseEvent) => {
        const hitPad = 14
        const bbox: [[number, number], [number, number]] = [
          [e.point.x - hitPad, e.point.y - hitPad],
          [e.point.x + hitPad, e.point.y + hitPad],
        ]
        const hits = map.queryRenderedFeatures(bbox, {
          layers: ['places-circle', ...PLACE_LABEL_LAYERS],
        })
        if (hits.length === 0) {
          if (pinnedClusterIdsRef.current.size > 0) {
            pinnedClusterIdsRef.current = new Set()
            scheduleRefreshCallouts()
          }
          onSelectPlaceRef.current(null)
          return
        }

        const hitDistById = new Map<string, number>()
        for (const feat of hits) {
          const id = feat.properties?.id
          if (typeof id !== 'string') continue
          let dist = hitPad
          if (feat.geometry.type === 'Point') {
            const [lng, lat] = feat.geometry.coordinates as [number, number]
            const pt = map.project([lng, lat])
            dist = Math.hypot(pt.x - e.point.x, pt.y - e.point.y)
          }
          const prev = hitDistById.get(id)
          if (prev === undefined || dist < prev) {
            hitDistById.set(id, dist)
          }
        }

        const ranked = Array.from(hitDistById.entries()).sort((a, b) => a[1] - b[1])
        const bestId = ranked[0]?.[0] ?? null
        const overlappingIds = ranked.filter(([, d]) => d <= 20).map(([id]) => id)

        if (overlappingIds.length >= 2) {
          pinnedClusterIdsRef.current = new Set(overlappingIds)
          scheduleRefreshCallouts()
        } else if (pinnedClusterIdsRef.current.size > 0) {
          pinnedClusterIdsRef.current = new Set()
          scheduleRefreshCallouts()
        }

        onSelectPlaceRef.current(bestId)
      })

      const setPointer = () => {
        map.getCanvas().style.cursor = 'pointer'
      }
      const clearPointer = () => {
        map.getCanvas().style.cursor = ''
      }
      for (const layerId of ['places-circle', ...PLACE_LABEL_LAYERS]) {
        map.on('mouseenter', layerId, setPointer)
        map.on('mouseleave', layerId, clearPointer)
      }

      // Reveal any hovered pin's name immediately on desktop so unlabeled markers stay discoverable
      map.on('mousemove', 'places-circle', (e) => {
        const feat = e.features?.[0]
        if (!feat || feat.geometry.type !== 'Point') {
          setHoveredPlace(null)
          return
        }
        const id = feat.properties?.id
        const name = feat.properties?.name
        const category = feat.properties?.category as AtlasFeatureCategory | undefined
        if (typeof id !== 'string' || typeof name !== 'string' || !category) {
          setHoveredPlace(null)
          return
        }
        const [lng, lat] = feat.geometry.coordinates as [number, number]
        const pt = map.project([lng, lat])
        setHoveredPlace((prev) =>
          prev && prev.id === id && Math.hypot(prev.x - pt.x, prev.y - pt.y) < 1
            ? prev
            : { id, name, category, x: pt.x, y: pt.y },
        )
      })
      map.on('mouseleave', 'places-circle', () => {
        setHoveredPlace(null)
      })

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

    // Sync GeoJSON data & overlap callouts whenever places, selection, overlay state, or highlights change
    useEffect(() => {
      const map = mapRef.current
      if (!map) return
      syncPlacesSource(map)
      scheduleRefreshCallouts()
    }, [places, selectedPlaceId, highlightedPlaceIds, hasRightOverlay, scheduleRefreshCallouts])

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

        {/* Instant hover pill for any hovered marker (only when not already selected or in a callout) */}
        {canvasContainer &&
          hoveredPlace &&
          hoveredPlace.id !== selectedPlaceId &&
          !callouts.some((c) => c.id === hoveredPlace.id) &&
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

        {/* Render leader lines & clickable callout pills inside MapLibre's canvas container so
            wheel/trackpad pinch, touch pinch-to-zoom, and drag-pan bubble straight to MapLibre */}
        {canvasContainer &&
          callouts.length > 0 &&
          createPortal(
            <>
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
              >
                {callouts.map((c) => (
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
                      strokeOpacity={c.isSelected ? 0.95 : 0.55}
                      strokeWidth={c.isSelected ? 1.75 : 1.15}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={c.pinX}
                      cy={c.pinY}
                      r={c.isSelected ? 3 : 2.2}
                      fill={c.isSelected ? 'var(--primary)' : 'var(--foreground)'}
                      fillOpacity={c.isSelected ? 0.95 : 0.65}
                    />
                  </g>
                ))}
              </svg>

              <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
                {callouts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={c.isSelected}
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
                      onSelectPlaceRef.current(c.id)
                    }}
                    style={{
                      left: `${c.labelX}px`,
                      top: `${c.labelY}px`,
                    }}
                    className={cn(
                      'pointer-events-auto absolute inline-flex min-h-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium shadow-sm backdrop-blur-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      c.isSelected
                        ? 'z-10 border-primary bg-primary text-primary-foreground shadow-md'
                        : c.isHighlighted
                          ? 'border-primary/45 bg-card/94 text-foreground hover:border-primary hover:bg-card'
                          : 'border-border/85 bg-card/90 text-foreground hover:border-primary/60 hover:bg-card',
                    )}
                  >
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        c.isSelected ? 'bg-primary-foreground' : ATLAS_CATEGORY_DOT_CLASS[c.category],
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
      </div>
    )
  },
)

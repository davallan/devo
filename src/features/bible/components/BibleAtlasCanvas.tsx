import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react'
import type { FeatureCollection } from 'geojson'
import {
  AttributionControl,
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
  readAtlasCategoryCanvasColors,
  readEntityCanvasColors,
} from '@/features/bible/lib/bibleEntityTheme'

// MapLibre v6 resolves its worker relative to `import.meta.url`, which breaks under
// Vite bundling/pre-bundling unless explicitly pointed at the Vite-resolved worker asset.
setWorkerUrl(maplibreWorkerUrl)

export interface BibleAtlasCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  flyToPlace: (lng: number, lat: number, zoom?: number) => void
  fitCoordinates: (coords: ReadonlyArray<[number, number]>) => void
  resetView: () => void
  getCamera: () => AtlasCameraState | null
}

interface BibleAtlasCanvasProps {
  places: readonly AtlasPlace[]
  selectedPlaceId: string | null
  highlightedPlaceIds?: ReadonlySet<string> | null
  /** Ordered `[lng, lat]` coordinates for an active Story Arc to render curved directional lines. */
  storyArcPath?: ReadonlyArray<[number, number]> | null
  showModernOverlay: boolean
  terrain3d: boolean
  initialCamera?: AtlasCameraState | null
  onSelectPlace: (placeId: string | null) => void
  onCameraChange?: (camera: AtlasCameraState) => void
  className?: string
}

/** Default framing centered on the Holy Land & Eastern Mediterranean biblical world. */
const DEFAULT_CENTER: [number, number] = [34.8, 32.6]
const DEFAULT_ZOOM = 5.4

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
  storyArc: string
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
      storyArc: readEntityCanvasColors(null, false).event,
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
  const storyArc = readEntityCanvasColors(styles, isDark).event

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
      storyArc,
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
    storyArc,
    text: '#14110F',
    textHalo: '#FFFFFF',
    strokeSurface: '#FFFFFF',
    categoryColors: readAtlasCategoryCanvasColors(styles, false),
  }
}

interface StoryArcSegment {
  a: [number, number]
  c: [number, number]
  b: [number, number]
  dist: number
  phaseOffset: number
}

const EMPTY_FEATURE_COLLECTION: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
}

/** Evaluates a quadratic Bézier curve at `t` in `[0, 1]`. */
function evalQuadBezier(
  a: [number, number],
  c: [number, number],
  b: [number, number],
  t: number,
): [number, number] {
  const mt = 1 - t
  return [
    mt * mt * a[0] + 2 * mt * t * c[0] + t * t * b[0],
    mt * mt * a[1] + 2 * mt * t * c[1] + t * t * b[1],
  ]
}

/** Builds gentle right-hand curved segments between consecutive Story Arc stops so outbound/return legs stay visually separated. */
function buildStoryArcSegments(
  stops: ReadonlyArray<[number, number]> | null | undefined,
): StoryArcSegment[] {
  if (!stops || stops.length < 2) return []
  const segments: StoryArcSegment[] = []
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]!
    const b = stops[i + 1]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dist = Math.hypot(dx, dy)
    if (dist < 1e-4) continue

    // Perpendicular bow to the right of travel direction (14% of chord length)
    const bow = Math.min(2.4, dist * 0.14)
    const nx = dy / dist
    const ny = -dx / dist
    const c: [number, number] = [(a[0] + b[0]) / 2 + nx * bow, (a[1] + b[1]) / 2 + ny * bow]

    segments.push({
      a,
      c,
      b,
      dist,
      phaseOffset: (i * 0.17) % 1,
    })
  }
  return segments
}

function buildStoryArcLinesGeoJson(segments: readonly StoryArcSegment[]): FeatureCollection {
  if (segments.length === 0) return EMPTY_FEATURE_COLLECTION
  const steps = 28
  return {
    type: 'FeatureCollection',
    features: segments.map((seg, idx) => {
      const coords: Array<[number, number]> = []
      for (let s = 0; s <= steps; s += 1) {
        coords.push(evalQuadBezier(seg.a, seg.c, seg.b, s / steps))
      }
      return {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
        properties: { index: idx },
      }
    }),
  }
}

/**
 * Generates traveling directional pulse beads (head + trailing tail dot) along each curved Story Arc leg,
 * inspired by the Bible Graph's directional traveling particles.
 */
function buildStoryArcPulsesGeoJson(
  segments: readonly StoryArcSegment[],
  progress: number,
): FeatureCollection {
  if (segments.length === 0) return EMPTY_FEATURE_COLLECTION
  const features: FeatureCollection['features'] = []

  for (const seg of segments) {
    const pulseCount = seg.dist > 3.2 ? 2 : 1
    for (let p = 0; p < pulseCount; p += 1) {
      const t = (progress - seg.phaseOffset + p / pulseCount + 10) % 1
      // Soft fade-in / fade-out right at the endpoint pins
      const edgeFade = Math.min(1, t / 0.08, (1 - t) / 0.08)
      const headCoord = evalQuadBezier(seg.a, seg.c, seg.b, t)
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: headCoord },
        properties: { kind: 'head', alpha: edgeFade },
      })

      const tailT = t - 0.045
      if (tailT > 0.01) {
        const tailCoord = evalQuadBezier(seg.a, seg.c, seg.b, tailT)
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: tailCoord },
          properties: { kind: 'tail', alpha: edgeFade * 0.55 },
        })
      }
    }
  }

  return {
    type: 'FeatureCollection',
    features,
  }
}

function buildPlacesGeoJson(
  places: readonly AtlasPlace[],
  selectedPlaceId: string | null,
  highlightedPlaceIds?: ReadonlySet<string> | null,
): FeatureCollection {
  const hasHighlight = Boolean(highlightedPlaceIds && highlightedPlaceIds.size > 0)

  return {
    type: 'FeatureCollection',
    features: places.map((place) => {
      const prominence = place.events.length * 12 + Math.min(250, place.refs)
      const isSelected = place.id === selectedPlaceId
      const isHighlighted = Boolean(highlightedPlaceIds?.has(place.id))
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
          sortKey: isSelected ? -100000 : isHighlighted ? -50000 - prominence : -prominence,
          isSelected: isSelected ? 1 : 0,
          isHighlighted: isHighlighted ? 1 : 0,
          dimmed: hasHighlight && !isHighlighted && !isSelected ? 1 : 0,
        },
      }
    }),
  }
}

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
  initialArcLines: FeatureCollection,
  initialArcPulses: FeatureCollection,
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
      'story-arc-lines': {
        type: 'geojson',
        data: initialArcLines,
      },
      'story-arc-pulses': {
        type: 'geojson',
        data: initialArcPulses,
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
      // Story Arc Connecting Curves & Animated Directional Pulses
      {
        id: 'story-arc-halo',
        type: 'line',
        source: 'story-arc-lines',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': colors.textHalo,
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 4.0, 9, 5.6],
          'line-opacity': colors.isDark ? 0.52 : 0.62,
        },
      },
      {
        id: 'story-arc-line',
        type: 'line',
        source: 'story-arc-lines',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': colors.storyArc,
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.9, 9, 3.0],
          'line-dasharray': [2.2, 2.0],
          'line-opacity': 0.85,
        },
      },
      {
        id: 'story-arc-pulse-glow',
        type: 'circle',
        source: 'story-arc-pulses',
        filter: ['==', ['get', 'kind'], 'head'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 6.5, 9, 9.0],
          'circle-color': colors.storyArc,
          'circle-blur': 0.72,
          'circle-opacity': ['*', ['get', 'alpha'], 0.45],
        },
      },
      {
        id: 'story-arc-pulse-tail',
        type: 'circle',
        source: 'story-arc-pulses',
        filter: ['==', ['get', 'kind'], 'tail'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 2.1, 9, 3.0],
          'circle-color': colors.storyArc,
          'circle-opacity': ['get', 'alpha'],
        },
      },
      {
        id: 'story-arc-pulse-core',
        type: 'circle',
        source: 'story-arc-pulses',
        filter: ['==', ['get', 'kind'], 'head'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.3, 9, 4.4],
          'circle-color': colors.storyArc,
          'circle-stroke-width': 1.25,
          'circle-stroke-color': colors.strokeSurface,
          'circle-opacity': ['get', 'alpha'],
          'circle-stroke-opacity': ['get', 'alpha'],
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
          'circle-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.2, 1],
          'circle-stroke-width': [
            'case',
            ['==', ['get', 'isSelected'], 1],
            2.6,
            ['==', ['get', 'isHighlighted'], 1],
            2.2,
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
      // High-Contrast Biblical Place Labels
      {
        id: 'places-label',
        type: 'symbol',
        source: 'biblical-places',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            [
              'case',
              ['==', ['get', 'isSelected'], 1],
              14,
              ['==', ['get', 'isHighlighted'], 1],
              13,
              11.8,
            ],
            8,
            [
              'case',
              ['==', ['get', 'isSelected'], 1],
              15.5,
              ['==', ['get', 'isHighlighted'], 1],
              14.2,
              13.2,
            ],
          ],
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-max-width': 9,
          'symbol-sort-key': ['get', 'sortKey'],
          'text-optional': false,
        },
        paint: {
          'text-color': colors.text,
          'text-halo-color': colors.textHalo,
          'text-halo-width': 2.4,
          'text-halo-blur': 0.2,
          'text-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.16, 1],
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
      storyArcPath,
      showModernOverlay,
      terrain3d,
      initialCamera,
      onSelectPlace,
      onCameraChange,
      className,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<MapLibreMap | null>(null)
    const onSelectPlaceRef = useRef(onSelectPlace)
    const onCameraChangeRef = useRef(onCameraChange)
    const storyArcSegmentsRef = useRef<StoryArcSegment[]>(buildStoryArcSegments(storyArcPath))
    const pulseProgressRef = useRef(0.5)
    const latestDataRef = useRef({
      places,
      selectedPlaceId,
      highlightedPlaceIds,
      storyArcPath,
      showModernOverlay,
      terrain3d,
    })

    useEffect(() => {
      onSelectPlaceRef.current = onSelectPlace
      onCameraChangeRef.current = onCameraChange
      latestDataRef.current = {
        places,
        selectedPlaceId,
        highlightedPlaceIds,
        storyArcPath,
        showModernOverlay,
        terrain3d,
      }
    }, [
      places,
      selectedPlaceId,
      highlightedPlaceIds,
      storyArcPath,
      showModernOverlay,
      terrain3d,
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
      const arcLinesSrc = map.getSource('story-arc-lines') as GeoJSONSource | undefined
      if (arcLinesSrc) {
        arcLinesSrc.setData(buildStoryArcLinesGeoJson(storyArcSegmentsRef.current))
      }
      const arcPulsesSrc = map.getSource('story-arc-pulses') as GeoJSONSource | undefined
      if (arcPulsesSrc) {
        arcPulsesSrc.setData(
          buildStoryArcPulsesGeoJson(storyArcSegmentsRef.current, pulseProgressRef.current),
        )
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
        map.flyTo({
          center: [lng, lat],
          zoom: targetZoom,
          duration: 680,
          essential: true,
        })
      },
      fitCoordinates: (coords: ReadonlyArray<[number, number]>) => {
        const map = mapRef.current
        if (!map || coords.length === 0) return
        if (coords.length === 1) {
          map.flyTo({ center: coords[0], zoom: 7.5, duration: 600 })
          return
        }
        const bounds = new LngLatBounds(coords[0], coords[0])
        for (const pt of coords) bounds.extend(pt)
        map.fitBounds(bounds, {
          padding: { top: 64, bottom: 72, left: 56, right: 56 },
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
          buildStoryArcLinesGeoJson(storyArcSegmentsRef.current),
          buildStoryArcPulsesGeoJson(storyArcSegmentsRef.current, pulseProgressRef.current),
        ),
        center: startCam ? [startCam.lng, startCam.lat] : DEFAULT_CENTER,
        zoom: startCam ? startCam.zoom : DEFAULT_ZOOM,
        pitch: startCam ? startCam.pitch : 0,
        minZoom: 2.8,
        maxZoom: 13.5,
        attributionControl: false,
      })
      mapRef.current = map

      map.addControl(
        new AttributionControl({
          compact: true,
          customAttribution:
            'OpenFreeMap · © OpenStreetMap contributors · AWS Terrain · Theographic',
        }),
        'bottom-left',
      )

      const onStyleReady = () => {
        syncPlacesSource(map)
        applyTerrainMode(map, latestDataRef.current.terrain3d, false)
      }

      map.on('style.load', onStyleReady)
      map.on('load', onStyleReady)
      if (map.isStyleLoaded()) {
        onStyleReady()
      }

      // Unified click handler with generous 14px tap bounding box for mobile thumb ergonomics
      map.on('click', (e: MapMouseEvent) => {
        const hitPad = 14
        const bbox: [[number, number], [number, number]] = [
          [e.point.x - hitPad, e.point.y - hitPad],
          [e.point.x + hitPad, e.point.y + hitPad],
        ]
        const hits = map.queryRenderedFeatures(bbox, {
          layers: ['places-circle', 'places-label'],
        })
        if (hits.length === 0) {
          onSelectPlaceRef.current(null)
          return
        }

        // Pick the place whose marker point is closest to the tap
        let bestId: string | null = null
        let bestDist = Infinity
        for (const feat of hits) {
          const id = feat.properties?.id
          if (typeof id !== 'string') continue
          if (feat.geometry.type === 'Point') {
            const [lng, lat] = feat.geometry.coordinates as [number, number]
            const pt = map.project([lng, lat])
            const dist = Math.hypot(pt.x - e.point.x, pt.y - e.point.y)
            if (dist < bestDist) {
              bestDist = dist
              bestId = id
            }
          } else if (!bestId) {
            bestId = id
          }
        }
        onSelectPlaceRef.current(bestId)
      })

      const setPointer = () => {
        map.getCanvas().style.cursor = 'pointer'
      }
      const clearPointer = () => {
        map.getCanvas().style.cursor = ''
      }
      for (const layerId of ['places-circle', 'places-label']) {
        map.on('mouseenter', layerId, setPointer)
        map.on('mouseleave', layerId, clearPointer)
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
            buildStoryArcLinesGeoJson(storyArcSegmentsRef.current),
            buildStoryArcPulsesGeoJson(storyArcSegmentsRef.current, pulseProgressRef.current),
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
        ro.disconnect()
        mo.disconnect()
        map.remove()
        mapRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- map initializes once; updates flow through imperative effects
    }, [])

    // Sync GeoJSON data whenever places, selection, or entity focus highlights change
    useEffect(() => {
      const map = mapRef.current
      if (!map) return
      syncPlacesSource(map)
    }, [places, selectedPlaceId, highlightedPlaceIds])

    // Sync curved Story Arc connecting lines & animate directional traveling pulses while active
    useEffect(() => {
      const segments = buildStoryArcSegments(storyArcPath)
      storyArcSegmentsRef.current = segments
      const map = mapRef.current

      const pushArcData = (progress: number) => {
        if (!map) return
        const linesSrc = map.getSource('story-arc-lines') as GeoJSONSource | undefined
        if (linesSrc) {
          linesSrc.setData(buildStoryArcLinesGeoJson(segments))
        }
        const pulsesSrc = map.getSource('story-arc-pulses') as GeoJSONSource | undefined
        if (pulsesSrc) {
          pulsesSrc.setData(buildStoryArcPulsesGeoJson(segments, progress))
        }
      }

      if (segments.length === 0) {
        pulseProgressRef.current = 0.5
        pushArcData(0.5)
        return
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      pushArcData(0.5)
      if (prefersReducedMotion) return

      let rafId = 0
      let lastFrameTime = performance.now()
      let lastPushTime = 0
      const CYCLE_MS = 3400

      const tick = (now: number) => {
        rafId = window.requestAnimationFrame(tick)
        if (document.hidden) {
          lastFrameTime = now
          return
        }
        const dt = now - lastFrameTime
        lastFrameTime = now
        pulseProgressRef.current = (pulseProgressRef.current + dt / CYCLE_MS) % 1

        // ~30fps GeoJSON updates keep traveling pulses silky with minimal mobile GPU/battery draw
        if (now - lastPushTime >= 32) {
          lastPushTime = now
          const activeMap = mapRef.current
          if (!activeMap) return
          const pulsesSrc = activeMap.getSource('story-arc-pulses') as GeoJSONSource | undefined
          if (pulsesSrc) {
            pulsesSrc.setData(buildStoryArcPulsesGeoJson(segments, pulseProgressRef.current))
          }
        }
      }

      rafId = window.requestAnimationFrame(tick)
      return () => {
        window.cancelAnimationFrame(rafId)
      }
    }, [storyArcPath])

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
      <div
        ref={containerRef}
        className={className ? `bible-atlas-map ${className}` : 'bible-atlas-map'}
        aria-label="Interactive Biblical Atlas map"
      />
    )
  },
)

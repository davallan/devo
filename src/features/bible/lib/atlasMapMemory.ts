import {
  ATLAS_FEATURE_CATEGORIES,
  type AtlasFeatureCategory,
} from '@/features/bible/lib/bibleAtlas'
import type { BiblicalEraId } from '@/features/bible/lib/theographicApi'

export interface AtlasCameraState {
  lng: number
  lat: number
  zoom: number
  pitch: number
}

export interface AtlasMapSnapshot {
  selectedEra: BiblicalEraId
  testament?: 'OT' | 'NT'
  book?: string
  categories: AtlasFeatureCategory[]
  selectedPlaceId: string | null
  focusedPersonId: string | null
  focusedEventId: string | null
  showModernOverlay: boolean
  terrain3d: boolean
  camera: AtlasCameraState | null
  updatedAt: number
}

const VALID_FILTER_CATEGORY_SET = new Set<AtlasFeatureCategory>(
  ATLAS_FEATURE_CATEGORIES.map((c) => c.id),
)

export function parseAtlasCategoriesParam(
  raw: string | undefined,
): AtlasFeatureCategory[] | null {
  if (!raw) return null
  const out: AtlasFeatureCategory[] = []
  const seen = new Set<AtlasFeatureCategory>()
  for (const part of raw.split(',')) {
    const trimmed = part.trim().toLowerCase() as AtlasFeatureCategory
    if (VALID_FILTER_CATEGORY_SET.has(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed)
      out.push(trimmed)
    }
  }
  if (out.length === 0 || out.length >= VALID_FILTER_CATEGORY_SET.size) return []
  return out
}

export function serializeAtlasCategoriesParam(
  categories: readonly AtlasFeatureCategory[],
): string | undefined {
  if (categories.length === 0 || categories.length >= VALID_FILTER_CATEGORY_SET.size) {
    return undefined
  }
  return ATLAS_FEATURE_CATEGORIES.map((c) => c.id)
    .filter((id) => categories.includes(id))
    .join(',')
}

const STORAGE_KEY = 'devo.bibleAtlas.mapState.v2'
const LATEST_KEY = '__latest__'
const MAX_ENTRIES = 16

const cache = new Map<string, AtlasMapSnapshot>()
let hydrated = false

function isValidCamera(raw: unknown): raw is AtlasCameraState {
  if (!raw || typeof raw !== 'object') return false
  const c = raw as Record<string, unknown>
  return (
    typeof c.lng === 'number' &&
    Number.isFinite(c.lng) &&
    typeof c.lat === 'number' &&
    Number.isFinite(c.lat) &&
    typeof c.zoom === 'number' &&
    Number.isFinite(c.zoom) &&
    typeof c.pitch === 'number' &&
    Number.isFinite(c.pitch)
  )
}

function hydrate(): void {
  if (hydrated || typeof window === 'undefined') return
  hydrated = true
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue
      const item = val as Record<string, unknown>
      if (
        typeof item.selectedEra === 'string' &&
        (item.selectedPlaceId === null || typeof item.selectedPlaceId === 'string') &&
        (item.focusedPersonId === null || typeof item.focusedPersonId === 'string') &&
        (item.focusedEventId === null || typeof item.focusedEventId === 'string') &&
        typeof item.showModernOverlay === 'boolean' &&
        typeof item.terrain3d === 'boolean' &&
        (item.camera === null || isValidCamera(item.camera)) &&
        typeof item.updatedAt === 'number'
      ) {
        let categories: AtlasFeatureCategory[] = []
        if (Array.isArray(item.categories)) {
          categories = item.categories.filter(
            (c): c is AtlasFeatureCategory =>
              typeof c === 'string' && VALID_FILTER_CATEGORY_SET.has(c as AtlasFeatureCategory),
          )
        } else if (
          typeof item.category === 'string' &&
          item.category !== 'all' &&
          VALID_FILTER_CATEGORY_SET.has(item.category as AtlasFeatureCategory)
        ) {
          categories = [item.category as AtlasFeatureCategory]
        }
        cache.set(key, {
          selectedEra: item.selectedEra as BiblicalEraId,
          testament:
            item.testament === 'OT' || item.testament === 'NT' ? item.testament : undefined,
          book: typeof item.book === 'string' && item.book ? item.book : undefined,
          categories,
          selectedPlaceId: item.selectedPlaceId,
          focusedPersonId: item.focusedPersonId,
          focusedEventId: item.focusedEventId,
          showModernOverlay: item.showModernOverlay,
          terrain3d: item.terrain3d,
          camera: item.camera,
          updatedAt: item.updatedAt,
        })
      }
    }
  } catch {
    // Ignore restricted storage errors
  }
}

function flush(): void {
  if (typeof window === 'undefined') return
  try {
    if (cache.size > MAX_ENTRIES) {
      const latest = cache.get(LATEST_KEY)
      const sorted = Array.from(cache.entries())
        .filter(([k]) => k !== LATEST_KEY)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      cache.clear()
      for (const [k, v] of sorted.slice(0, MAX_ENTRIES - 1)) cache.set(k, v)
      if (latest) cache.set(LATEST_KEY, latest)
    }
    const obj: Record<string, AtlasMapSnapshot> = {}
    for (const [k, v] of cache.entries()) obj[k] = v
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj))
  } catch {
    // Ignore storage errors
  }
}

export function readAtlasSnapshot(historyKey: string): AtlasMapSnapshot | null {
  if (!historyKey) return null
  hydrate()
  return cache.get(historyKey) ?? null
}

export function readLatestAtlasSnapshot(): AtlasMapSnapshot | null {
  hydrate()
  return cache.get(LATEST_KEY) ?? null
}

export function writeAtlasSnapshot(
  historyKey: string,
  snapshot: Omit<AtlasMapSnapshot, 'updatedAt'>,
): void {
  hydrate()
  const record: AtlasMapSnapshot = { ...snapshot, updatedAt: Date.now() }
  if (historyKey) cache.set(historyKey, record)
  cache.set(LATEST_KEY, record)
  flush()
}

export function clearLatestAtlasSnapshot(historyKey?: string): void {
  hydrate()
  cache.delete(LATEST_KEY)
  if (historyKey) cache.delete(historyKey)
  flush()
}

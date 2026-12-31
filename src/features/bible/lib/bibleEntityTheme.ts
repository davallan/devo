import type { AtlasFeatureCategory } from '@/features/bible/lib/bibleAtlas'
import type { GraphNodeType } from '@/features/bible/lib/bibleGraphMap'
import type { BibleGraphEntityType } from '@/features/bible/lib/theographicApi'

export type AnyBibleEntityType = GraphNodeType | BibleGraphEntityType | 'place'

export interface BibleEntityThemeMeta {
  kind: GraphNodeType
  routeType: BibleGraphEntityType
  label: string
  pluralLabel: string
  cssVar: string
  textClass: string
  dotClass: string
  activePillClass: string
  softBadgeClass: string
}

/** Normalizes any singular/plural entity type string to canonical `GraphNodeType`. */
export function normalizeBibleEntityType(type: AnyBibleEntityType): GraphNodeType {
  switch (type) {
    case 'person':
    case 'people':
      return 'person'
    case 'event':
    case 'events':
      return 'event'
    case 'location':
    case 'place':
    case 'places':
      return 'location'
    case 'group':
    case 'groups':
      return 'group'
  }
}

/**
 * Single source of truth for Bible Graph entity colors and labels across Graph, Map,
 * Timeline, Entity pages, Chapter Context, and Command Palette.
 *
 * All Tailwind classes reference theme-harmonized CSS custom properties defined in `src/index.css`
 * for Parchment, Sepia, Sage, Slate, and Midnight (Light & Dark).
 */
export const BIBLE_ENTITY_META: Record<GraphNodeType, BibleEntityThemeMeta> = {
  person: {
    kind: 'person',
    routeType: 'people',
    label: 'Person',
    pluralLabel: 'People',
    cssVar: '--entity-person',
    textClass: 'text-entity-person',
    dotClass: 'bg-entity-person',
    activePillClass: 'border-entity-person/45 bg-entity-person/12 text-foreground',
    softBadgeClass: 'border-entity-person/40 bg-entity-person/12 text-entity-person',
  },
  event: {
    kind: 'event',
    routeType: 'events',
    label: 'Event',
    pluralLabel: 'Events',
    cssVar: '--entity-event',
    textClass: 'text-entity-event',
    dotClass: 'bg-entity-event',
    activePillClass: 'border-entity-event/45 bg-entity-event/12 text-foreground',
    softBadgeClass: 'border-entity-event/40 bg-entity-event/12 text-entity-event',
  },
  location: {
    kind: 'location',
    routeType: 'places',
    label: 'Place',
    pluralLabel: 'Places',
    cssVar: '--entity-place',
    textClass: 'text-entity-place',
    dotClass: 'bg-entity-place',
    activePillClass: 'border-entity-place/45 bg-entity-place/12 text-foreground',
    softBadgeClass: 'border-entity-place/40 bg-entity-place/12 text-entity-place',
  },
  group: {
    kind: 'group',
    routeType: 'groups',
    label: 'Group',
    pluralLabel: 'Groups',
    cssVar: '--entity-group',
    textClass: 'text-entity-group',
    dotClass: 'bg-entity-group',
    activePillClass: 'border-entity-group/45 bg-entity-group/12 text-foreground',
    softBadgeClass: 'border-entity-group/40 bg-entity-group/12 text-entity-group',
  },
}

export function getBibleEntityMeta(type: AnyBibleEntityType): BibleEntityThemeMeta {
  return BIBLE_ENTITY_META[normalizeBibleEntityType(type)]
}

/** Shared Tailwind dot classes for Map place sub-categories, backed by theme CSS tokens. */
export const ATLAS_CATEGORY_DOT_CLASS: Record<AtlasFeatureCategory, string> = {
  city: 'bg-atlas-city',
  region: 'bg-atlas-region',
  mountain: 'bg-atlas-mountain',
  water: 'bg-atlas-water',
  landmark: 'bg-atlas-landmark',
  island: 'bg-atlas-island',
  other: 'bg-entity-place',
}

/** Shared Tailwind icon color classes for Map place sub-categories, backed by theme CSS tokens. */
export const ATLAS_CATEGORY_TEXT_CLASS: Record<AtlasFeatureCategory, string> = {
  city: 'text-atlas-city',
  region: 'text-atlas-region',
  mountain: 'text-atlas-mountain',
  water: 'text-atlas-water',
  landmark: 'text-atlas-landmark',
  island: 'text-atlas-island',
  other: 'text-entity-place',
}

/** Shared Tailwind active-toggle classes for Map place sub-category icon buttons. */
export const ATLAS_CATEGORY_ACTIVE_CLASS: Record<AtlasFeatureCategory, string> = {
  city: 'border-atlas-city/55 bg-atlas-city/15 text-atlas-city',
  region: 'border-atlas-region/55 bg-atlas-region/15 text-atlas-region',
  mountain: 'border-atlas-mountain/55 bg-atlas-mountain/15 text-atlas-mountain',
  water: 'border-atlas-water/55 bg-atlas-water/15 text-atlas-water',
  landmark: 'border-atlas-landmark/55 bg-atlas-landmark/15 text-atlas-landmark',
  island: 'border-atlas-island/55 bg-atlas-island/15 text-atlas-island',
  other: 'border-entity-place/55 bg-entity-place/15 text-entity-place',
}

const FALLBACK_ENTITY_LIGHT: Record<GraphNodeType, string> = {
  person: '#A85D14',
  event: '#4B539B',
  location: '#1D6F6A',
  group: '#9E3B63',
}

const FALLBACK_ENTITY_DARK: Record<GraphNodeType, string> = {
  person: '#E5A952',
  event: '#9BA4E8',
  location: '#5CC5BA',
  group: '#E089AB',
}

const FALLBACK_ATLAS_LIGHT: Record<AtlasFeatureCategory, string> = {
  city: '#B35221',
  region: '#4B539B',
  mountain: '#4F6B2F',
  water: '#256A91',
  landmark: '#9E3B63',
  island: '#1D6F6A',
  other: '#1D6F6A',
}

const FALLBACK_ATLAS_DARK: Record<AtlasFeatureCategory, string> = {
  city: '#E5975E',
  region: '#9BA4E8',
  mountain: '#9FC470',
  water: '#69B5DC',
  landmark: '#E089AB',
  island: '#5CC5BA',
  other: '#5CC5BA',
}

/** Converts a `#RRGGBB` hex string to `rgba(r, g, b, alpha)` for Canvas 2D / WebGL styling. */
export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.trim().replace(/^#/, '')
  if (cleaned.length !== 6) return hex
  const r = Number.parseInt(cleaned.slice(0, 2), 16)
  const g = Number.parseInt(cleaned.slice(2, 4), 16)
  const b = Number.parseInt(cleaned.slice(4, 6), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Reads the active theme's resolved `--entity-*` hex colors from `:root` for canvas rendering. */
export function readEntityCanvasColors(
  styles: CSSStyleDeclaration | null,
  isDark: boolean,
): Record<GraphNodeType, string> {
  const fallback = isDark ? FALLBACK_ENTITY_DARK : FALLBACK_ENTITY_LIGHT
  if (!styles) return fallback
  const read = (varName: string, fb: string) => styles.getPropertyValue(varName).trim() || fb
  return {
    person: read('--entity-person', fallback.person),
    event: read('--entity-event', fallback.event),
    location: read('--entity-place', fallback.location),
    group: read('--entity-group', fallback.group),
  }
}

/** Reads the active theme's resolved `--atlas-*` hex colors from `:root` for MapLibre pins. */
export function readAtlasCategoryCanvasColors(
  styles: CSSStyleDeclaration | null,
  isDark: boolean,
): Record<AtlasFeatureCategory, string> {
  const fallback = isDark ? FALLBACK_ATLAS_DARK : FALLBACK_ATLAS_LIGHT
  if (!styles) return fallback
  const read = (varName: string, fb: string) => styles.getPropertyValue(varName).trim() || fb
  return {
    city: read('--atlas-city', fallback.city),
    region: read('--atlas-region', fallback.region),
    mountain: read('--atlas-mountain', fallback.mountain),
    water: read('--atlas-water', fallback.water),
    landmark: read('--atlas-landmark', fallback.landmark),
    island: read('--atlas-island', fallback.island),
    other: read('--entity-place', fallback.other),
  }
}

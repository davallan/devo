import { getBibleBook, type Testament } from '@/features/bible/data/bibleBooks'
import {
  type BibleStoryArc,
  extractStoryArcs,
  orderEventsChronologically,
  type RawBibleGraphDataset,
  type RawBibleGraphNode,
} from '@/features/bible/lib/bibleGraphMap'
import type { BiblicalEraId } from '@/features/bible/lib/theographicApi'

export type AtlasFeatureCategory =
  | 'city'
  | 'region'
  | 'landmark'
  | 'mountain'
  | 'water'
  | 'island'
  | 'other'

export interface AtlasPlace {
  id: string
  name: string
  lat: number
  lng: number
  era: Exclude<BiblicalEraId, 'all'>
  refs: number
  featureType: string
  category: AtlasFeatureCategory
  books: string[]
  events: RawBibleGraphNode[]
  peopleBorn: RawBibleGraphNode[]
  peopleDied: RawBibleGraphNode[]
  peopleActive: RawBibleGraphNode[]
  groupsActive: RawBibleGraphNode[]
  parentPlaces: RawBibleGraphNode[]
  childPlaces: RawBibleGraphNode[]
}

export interface AtlasAssociatedLocation {
  place: AtlasPlace
  events: RawBibleGraphNode[]
  note?: string
}

export interface AtlasEntityFocus {
  kind: 'person' | 'event'
  id: string
  title: string
  subtitle: string
  era: Exclude<BiblicalEraId, 'all'>
  isStoryArc?: boolean
  eventCount?: number
  locations: AtlasAssociatedLocation[]
  locationIdSet: Set<string>
}

export const ATLAS_FEATURE_CATEGORIES: ReadonlyArray<{
  id: AtlasFeatureCategory
  label: string
}> = [
  { id: 'city', label: 'Cities' },
  { id: 'region', label: 'Regions' },
  { id: 'mountain', label: 'Mountains' },
  { id: 'water', label: 'Waters' },
  { id: 'landmark', label: 'Landmarks' },
  { id: 'island', label: 'Islands' },
]

export function classifyFeatureCategory(featureType?: string): AtlasFeatureCategory {
  const lower = (featureType ?? '').toLowerCase()
  if (lower.includes('city') || lower.includes('town') || lower.includes('village')) return 'city'
  if (lower.includes('region') || lower.includes('country') || lower.includes('territory')) {
    return 'region'
  }
  if (lower.includes('mountain') || lower.includes('hill') || lower.includes('valley')) {
    return 'mountain'
  }
  if (
    lower.includes('water') ||
    lower.includes('sea') ||
    lower.includes('river') ||
    lower.includes('lake')
  ) {
    return 'water'
  }
  if (lower.includes('island')) return 'island'
  if (lower.includes('landmark') || lower.includes('structure') || lower.includes('site')) {
    return 'landmark'
  }
  return 'other'
}

export interface AtlasIndex {
  places: AtlasPlace[]
  placeById: Map<string, AtlasPlace>
  people: RawBibleGraphNode[]
  eventsWithLocations: RawBibleGraphNode[]
  storyArcs: BibleStoryArc[]
  nodeById: Map<string, RawBibleGraphNode>
}

/** Builds a fast indexed atlas of all geocoded biblical places and their linked events and people. */
export function buildBibleAtlasIndex(dataset: RawBibleGraphDataset): AtlasIndex {
  const nodeById = new Map<string, RawBibleGraphNode>()
  for (const n of dataset.nodes) nodeById.set(n.id, n)

  const eventPeople = new Map<string, RawBibleGraphNode[]>()
  const eventGroups = new Map<string, RawBibleGraphNode[]>()
  const placeEvents = new Map<string, RawBibleGraphNode[]>()
  const placeBorn = new Map<string, RawBibleGraphNode[]>()
  const placeDied = new Map<string, RawBibleGraphNode[]>()
  const placeParents = new Map<string, RawBibleGraphNode[]>()
  const placeChildren = new Map<string, RawBibleGraphNode[]>()
  const geocodedEventIds = new Set<string>()
  const geocodedPersonIds = new Set<string>()

  const pushMap = <T,>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key)
    if (list) list.push(value)
    else map.set(key, [value])
  }

  const hasCoords = (n: RawBibleGraphNode | undefined) =>
    Boolean(
      n &&
        n.type === 'location' &&
        typeof n.lat === 'number' &&
        typeof n.lng === 'number' &&
        Number.isFinite(n.lat) &&
        Number.isFinite(n.lng),
    )

  for (const e of dataset.edges) {
    const s = nodeById.get(e.s)
    const t = nodeById.get(e.t)
    if (!s || !t) continue

    if (e.k === 'ep') {
      pushMap(eventPeople, s.id, t)
    } else if (e.k === 'eg') {
      pushMap(eventGroups, s.id, t)
    } else if (e.k === 'el' && hasCoords(t)) {
      pushMap(placeEvents, t.id, s)
      geocodedEventIds.add(s.id)
    } else if (e.k === 'bio' && hasCoords(t)) {
      if (e.l === 'born') pushMap(placeBorn, t.id, s)
      else if (e.l === 'died') pushMap(placeDied, t.id, s)
      geocodedPersonIds.add(s.id)
    } else if (e.k === 'loc') {
      pushMap(placeParents, s.id, t)
      pushMap(placeChildren, t.id, s)
    }
  }

  // Mark any person who participated in a geocoded event
  for (const evId of geocodedEventIds) {
    for (const p of eventPeople.get(evId) ?? []) {
      geocodedPersonIds.add(p.id)
    }
  }

  const places: AtlasPlace[] = []
  const placeById = new Map<string, AtlasPlace>()
  const people: RawBibleGraphNode[] = []
  const eventsWithLocations: RawBibleGraphNode[] = []

  for (const n of dataset.nodes) {
    if (n.type === 'person' && geocodedPersonIds.has(n.id)) {
      people.push(n)
      continue
    }
    if (n.type === 'event' && geocodedEventIds.has(n.id)) {
      eventsWithLocations.push(n)
      continue
    }
    if (!hasCoords(n)) continue

    const events = [...(placeEvents.get(n.id) ?? [])].sort(
      (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name),
    )

    const peopleSeen = new Set<string>()
    const peopleActive: RawBibleGraphNode[] = []
    const groupsSeen = new Set<string>()
    const groupsActive: RawBibleGraphNode[] = []

    for (const ev of events) {
      for (const p of eventPeople.get(ev.id) ?? []) {
        if (!peopleSeen.has(p.id)) {
          peopleSeen.add(p.id)
          peopleActive.push(p)
        }
      }
      for (const gr of eventGroups.get(ev.id) ?? []) {
        if (!groupsSeen.has(gr.id)) {
          groupsSeen.add(gr.id)
          groupsActive.push(gr)
        }
      }
    }
    peopleActive.sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name))
    groupsActive.sort((a, b) => a.name.localeCompare(b.name))

    const place: AtlasPlace = {
      id: n.id,
      name: n.name,
      lat: n.lat!,
      lng: n.lng!,
      era: n.era,
      refs: n.refs,
      featureType: n.sub ?? 'Site',
      category: classifyFeatureCategory(n.sub),
      books: n.books ?? [],
      events,
      peopleBorn: placeBorn.get(n.id) ?? [],
      peopleDied: placeDied.get(n.id) ?? [],
      peopleActive,
      groupsActive,
      parentPlaces: placeParents.get(n.id) ?? [],
      childPlaces: placeChildren.get(n.id) ?? [],
    }
    places.push(place)
    placeById.set(place.id, place)
  }

  places.sort((a, b) => b.events.length - a.events.length || b.refs - a.refs)
  people.sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name))
  eventsWithLocations.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))
  const storyArcs = extractStoryArcs(dataset).filter((arc) => arc.locationIds.length >= 2)

  return { places, placeById, people, eventsWithLocations, storyArcs, nodeById }
}

/** Filters geocoded biblical places by Era, Bible Book/Testament, and Feature Category. */
export function filterAtlasPlaces(
  index: AtlasIndex,
  options: {
    selectedEra: BiblicalEraId
    testament?: Testament
    book?: string
    category?: AtlasFeatureCategory | 'all'
  },
): AtlasPlace[] {
  const { selectedEra, testament, book, category = 'all' } = options

  return index.places.filter((place) => {
    if (category !== 'all' && place.category !== category) return false

    if (selectedEra !== 'all') {
      const hasEraEvent = place.events.some((ev) => ev.era === selectedEra)
      if (!hasEraEvent && place.era !== selectedEra) return false
    }

    if (book) {
      const inPlaceBooks = place.books.includes(book)
      const inEventBooks = place.events.some((ev) => ev.books?.includes(book))
      if (!inPlaceBooks && !inEventBooks) return false
    } else if (testament) {
      const matchesTestament = (codes?: string[]) =>
        Boolean(codes?.some((c) => getBibleBook(c)?.testament === testament))
      if (!matchesTestament(place.books) && !place.events.some((ev) => matchesTestament(ev.books))) {
        return false
      }
    }

    return true
  })
}

/**
 * Collects all geocoded locations directly associated with a Person (participated events +
 * birth/death places) or an Event (direct locations + any sub-events in a story arc).
 */
export function buildAtlasEntityFocus(
  dataset: RawBibleGraphDataset,
  index: AtlasIndex,
  kind: 'person' | 'event',
  targetId: string,
): AtlasEntityFocus | null {
  const targetNode = index.nodeById.get(targetId)
  if (!targetNode) return null

  const byPlaceId = new Map<string, AtlasAssociatedLocation>()
  const firstOrderByPlaceId = new Map<string, number>()
  let orderCursor = 0
  const touchLocation = (place: AtlasPlace, event: RawBibleGraphNode | null, note?: string) => {
    let entry = byPlaceId.get(place.id)
    if (!entry) {
      entry = { place, events: [], note }
      byPlaceId.set(place.id, entry)
      firstOrderByPlaceId.set(place.id, orderCursor++)
    }
    if (event && !entry.events.some((ev) => ev.id === event.id)) {
      entry.events.push(event)
    }
    if (note) {
      entry.note = entry.note && !entry.note.includes(note) ? `${entry.note} · ${note}` : note
    }
  }

  const eventLocations = new Map<string, AtlasPlace[]>()
  for (const e of dataset.edges) {
    if (e.k !== 'el') continue
    const place = index.placeById.get(e.t)
    if (!place) continue
    const list = eventLocations.get(e.s)
    if (list) list.push(place)
    else eventLocations.set(e.s, [place])
  }

  let isStoryArc = false
  let arcEventCount = 0

  if (kind === 'person') {
    for (const e of dataset.edges) {
      if (e.k === 'ep' && e.t === targetId) {
        const ev = index.nodeById.get(e.s)
        if (!ev) continue
        for (const pl of eventLocations.get(ev.id) ?? []) {
          touchLocation(pl, ev)
        }
      } else if (e.k === 'bio' && e.s === targetId) {
        const pl = index.placeById.get(e.t)
        if (!pl) continue
        touchLocation(pl, null, e.l === 'born' ? 'Born here' : 'Died here')
      }
    }
  } else {
    // Direct event locations
    for (const pl of eventLocations.get(targetId) ?? []) {
      touchLocation(pl, targetNode)
    }
    // If this event is a story arc (`partOf` parent), include sub-event locations in curated chronological order
    const subEvents: RawBibleGraphNode[] = []
    for (const e of dataset.edges) {
      if (e.k === 'arc' && e.t === targetId) {
        const subEv = index.nodeById.get(e.s)
        if (subEv) subEvents.push(subEv)
      }
    }
    if (subEvents.length > 0) {
      isStoryArc = true
      arcEventCount = subEvents.length
      const orderedSubEvents = orderEventsChronologically(subEvents, dataset)
      for (const subEv of orderedSubEvents) {
        for (const pl of eventLocations.get(subEv.id) ?? []) {
          touchLocation(pl, subEv)
        }
      }
    }
  }

  const locations = Array.from(byPlaceId.values())
  if (isStoryArc) {
    // Preserve chronological order of first appearance along the Story Arc
    locations.sort(
      (a, b) =>
        (firstOrderByPlaceId.get(a.place.id) ?? 9999) -
        (firstOrderByPlaceId.get(b.place.id) ?? 9999),
    )
  } else {
    for (const loc of locations) {
      loc.events.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))
    }
    locations.sort(
      (a, b) =>
        b.events.length - a.events.length ||
        b.place.refs - a.place.refs ||
        a.place.name.localeCompare(b.place.name),
    )
  }

  if (locations.length === 0) return null

  return {
    kind,
    id: targetId,
    title: targetNode.name,
    subtitle:
      kind === 'person'
        ? `${locations.length} ${locations.length === 1 ? 'location' : 'locations'} in Scripture`
        : isStoryArc
          ? [
              targetNode.sub,
              `${arcEventCount} ${arcEventCount === 1 ? 'event' : 'events'}`,
              `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}`,
            ]
              .filter(Boolean)
              .join(' · ')
          : [
              targetNode.sub,
              `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}`,
            ]
              .filter(Boolean)
              .join(' · '),
    era: targetNode.era,
    isStoryArc,
    eventCount: isStoryArc ? arcEventCount : undefined,
    locations,
    locationIdSet: new Set(locations.map((l) => l.place.id)),
  }
}

/** Formats coordinates cleanly as e.g. `"31.78° N, 35.23° E"`. */
export function formatAtlasCoords(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'W'}`
}

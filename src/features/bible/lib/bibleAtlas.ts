import type { ApiDatasetPlaceSummary } from 'free-use-bible-api'
import { getBibleBook, type Testament } from '@/features/bible/data/bibleBooks'
import type { RawBibleGraphDataset, RawBibleGraphNode } from '@/features/bible/lib/bibleGraphMap'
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
  aka?: string[]
  books: string[]
  events: RawBibleGraphNode[]
  peopleBorn: RawBibleGraphNode[]
  peopleDied: RawBibleGraphNode[]
  peopleActive: RawBibleGraphNode[]
  groupsActive: RawBibleGraphNode[]
  parentPlaces: RawBibleGraphNode[]
  childPlaces: RawBibleGraphNode[]
  /** True for geocoded places merged from the full offline Theographic directory (outside the core graph). */
  isDirectoryOnly?: boolean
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
  nodeById: Map<string, RawBibleGraphNode>
}

/**
 * Builds a fast indexed atlas of all geocoded biblical places (combining the rich graph
 * dataset with the complete offline Theographic places directory) and their linked events and people.
 */
export function buildBibleAtlasIndex(
  dataset: RawBibleGraphDataset,
  directoryPlaces?: readonly ApiDatasetPlaceSummary[] | null,
): AtlasIndex {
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
    } else if (e.k === 'loc' && e.l !== 'same-as') {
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
      aka: n.aka,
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

  // Merge all remaining geocoded biblical places from the full offline Theographic directory
  if (directoryPlaces && directoryPlaces.length > 0) {
    for (const summary of directoryPlaces) {
      if (placeById.has(summary.id)) continue
      if (
        typeof summary.latitude !== 'number' ||
        typeof summary.longitude !== 'number' ||
        !Number.isFinite(summary.latitude) ||
        !Number.isFinite(summary.longitude)
      ) {
        continue
      }
      const dirPlace: AtlasPlace = {
        id: summary.id,
        name: summary.name,
        lat: summary.latitude,
        lng: summary.longitude,
        era: 'divided-kingdom',
        refs: summary.numberOfReferences ?? 0,
        featureType: summary.featureType ?? 'Biblical Site',
        category: classifyFeatureCategory(summary.featureType),
        books: [],
        events: [],
        peopleBorn: [],
        peopleDied: [],
        peopleActive: [],
        groupsActive: [],
        parentPlaces: [],
        childPlaces: [],
        isDirectoryOnly: true,
      }
      places.push(dirPlace)
      placeById.set(dirPlace.id, dirPlace)
    }
  }

  places.sort((a, b) => b.events.length - a.events.length || b.refs - a.refs)
  people.sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name))
  eventsWithLocations.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))

  return { places, placeById, people, eventsWithLocations, nodeById }
}

/** Filters geocoded biblical places by Era, Bible Book/Testament, and Feature Categories. */
export function filterAtlasPlaces(
  index: AtlasIndex,
  options: {
    selectedEra: BiblicalEraId
    testament?: Testament
    book?: string
    categories?: readonly AtlasFeatureCategory[]
  },
): AtlasPlace[] {
  const { selectedEra, testament, book, categories } = options
  const hasCategoryFilter = Boolean(categories && categories.length > 0)

  return index.places.filter((place) => {
    if (hasCategoryFilter && !categories!.includes(place.category)) return false

    if (selectedEra !== 'all') {
      if (place.isDirectoryOnly) return false
      const hasEraEvent = place.events.some((ev) => ev.era === selectedEra)
      if (!hasEraEvent && place.era !== selectedEra) return false
    }

    if (book) {
      if (place.isDirectoryOnly) return false
      const inPlaceBooks = place.books.includes(book)
      const inEventBooks = place.events.some((ev) => ev.books?.includes(book))
      if (!inPlaceBooks && !inEventBooks) return false
    } else if (testament) {
      if (place.isDirectoryOnly) return false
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
 * birth/death places) or an Event.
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
  const touchLocation = (place: AtlasPlace, event: RawBibleGraphNode | null, note?: string) => {
    let entry = byPlaceId.get(place.id)
    if (!entry) {
      entry = { place, events: [], note }
      byPlaceId.set(place.id, entry)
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
    for (const pl of eventLocations.get(targetId) ?? []) {
      touchLocation(pl, targetNode)
    }
  }

  const locations = Array.from(byPlaceId.values())
  for (const loc of locations) {
    loc.events.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.name.localeCompare(b.name))
  }
  locations.sort(
    (a, b) =>
      b.events.length - a.events.length ||
      b.place.refs - a.place.refs ||
      a.place.name.localeCompare(b.place.name),
  )

  if (locations.length === 0) return null

  return {
    kind,
    id: targetId,
    title: targetNode.name,
    subtitle:
      kind === 'person'
        ? `${locations.length} ${locations.length === 1 ? 'location' : 'locations'} in Scripture`
        : [
            targetNode.sub,
            `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}`,
          ]
            .filter(Boolean)
            .join(' · '),
    era: targetNode.era,
    locations,
    locationIdSet: new Set(locations.map((l) => l.place.id)),
  }
}

/** Formats coordinates cleanly as e.g. `"31.78° N, 35.23° E"`. */
export function formatAtlasCoords(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'W'}`
}

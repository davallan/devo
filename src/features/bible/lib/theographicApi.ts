import {
  type ApiDatasetEntityBookChapter,
  type ApiDatasetEntityChapterData,
  type ApiDatasetEvent,
  type ApiDatasetEvents,
  type ApiDatasetPeople,
  type ApiDatasetPeopleGroup,
  type ApiDatasetPeopleGroups,
  type ApiDatasetPerson,
  type ApiDatasetPlace,
  type ApiDatasetPlaces,
  type DatasetEvent,
  type DatasetPeopleGroup,
  type DatasetPerson,
  type DatasetPlace,
  FreeUseBibleApi,
  type VerseRef,
} from 'free-use-bible-api'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import {
  BIBLE_GRAPH_DATASET_VERSION,
  BIBLE_GRAPH_DIRECTORY_KEY,
  clearBibleGraphData,
  getBibleGraphCacheEntry,
  isIndexedDbAvailable,
  type OfflineBibleGraphDirectory,
  putBibleGraphCacheEntry,
  putBibleGraphDirectory,
} from '@/features/bible/lib/offlineBibleDb'
import { queryClient } from '@/lib/queryClient'

export const THEOGRAPHIC_DATASET_ID = 'theographic'
const THEOGRAPHIC_API_BASE = 'https://bible.helloao.org/api/d/theographic'
const BIBLE_GRAPH_ENABLED_KEY = 'devo.bibleGraph.enabled.v1'

export const BIBLE_GRAPH_DIRECTORY_QUERY_KEY = ['bible-graph-directory'] as const

const bibleApi = new FreeUseBibleApi({ useCache: false })

export type BibleGraphEntityType = 'people' | 'places' | 'events' | 'groups'

export interface BibleGraphSyncState {
  phase: 'idle' | 'downloading' | 'clearing'
  enabled: boolean
  error: string | null
}

export interface BibleGraphSearchMatch {
  type: BibleGraphEntityType
  id: string
  name: string
  subtitle?: string
  referenceCount?: number
}

export interface VerseGraphEntityChip {
  type: 'people' | 'places' | 'events'
  id: string
  name: string
  subtitle?: string
}

export type BiblicalEraId =
  | 'all'
  | 'patriarchs'
  | 'exodus'
  | 'judges'
  | 'united-kingdom'
  | 'divided-kingdom'
  | 'exile-return'
  | 'life-of-jesus'
  | 'early-church'

export interface BiblicalEra {
  id: Exclude<BiblicalEraId, 'all'>
  label: string
  shortLabel: string
  rangeLabel: string
}

export const BIBLICAL_ERAS: readonly BiblicalEra[] = [
  {
    id: 'patriarchs',
    label: 'Creation & Patriarchs',
    shortLabel: 'Patriarchs',
    rangeLabel: 'Before 1500 BC',
  },
  {
    id: 'exodus',
    label: 'Exodus & Conquest',
    shortLabel: 'Exodus',
    rangeLabel: '1500 – 1380 BC',
  },
  {
    id: 'judges',
    label: 'Judges & Ruth',
    shortLabel: 'Judges',
    rangeLabel: '1380 – 1055 BC',
  },
  {
    id: 'united-kingdom',
    label: 'United Kingdom',
    shortLabel: 'United Kingdom',
    rangeLabel: '1055 – 974 BC',
  },
  {
    id: 'divided-kingdom',
    label: 'Divided Kingdom & Prophets',
    shortLabel: 'Divided Kingdom',
    rangeLabel: '974 – 586 BC',
  },
  {
    id: 'exile-return',
    label: 'Exile & Return',
    shortLabel: 'Exile & Return',
    rangeLabel: '586 – 10 BC',
  },
  {
    id: 'life-of-jesus',
    label: 'Life & Ministry of Jesus',
    shortLabel: 'Life of Jesus',
    rangeLabel: '10 BC – AD 30',
  },
  {
    id: 'early-church',
    label: 'Early Church & Apostles',
    shortLabel: 'Early Church',
    rangeLabel: 'AD 30 – AD 100',
  },
] as const

function readEnabledPreference(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(BIBLE_GRAPH_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

function writeEnabledPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(BIBLE_GRAPH_ENABLED_KEY, '1')
    } else {
      window.localStorage.removeItem(BIBLE_GRAPH_ENABLED_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

let state: BibleGraphSyncState = {
  phase: 'idle',
  enabled: readEnabledPreference(),
  error: null,
}
let activeAbortController: AbortController | null = null
const listeners = new Set<() => void>()

function setState(patch: Partial<BibleGraphSyncState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

export function getBibleGraphSyncState(): BibleGraphSyncState {
  return state
}

export function subscribeBibleGraphSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isBibleGraphSupported(): boolean {
  return isIndexedDbAvailable()
}

export function setBibleGraphEnabled(enabled: boolean): void {
  writeEnabledPreference(enabled)
  setState({ enabled, error: null })
}

export function cancelBibleGraphDownload(): void {
  if (activeAbortController) {
    activeAbortController.abort()
    activeAbortController = null
  }
  if (state.phase === 'downloading') {
    setState({ phase: 'idle', error: null })
  }
}

/**
 * Downloads the Theographic Bible Metadata directory indexes (`people`, `places`,
 * `events`, `groups` — ~823 KB total) into IndexedDB and enables the add-on.
 */
export async function downloadBibleGraphDirectory(options?: {
  rebuild?: boolean
}): Promise<OfflineBibleGraphDirectory | null> {
  if (state.phase === 'downloading' || state.phase === 'clearing') {
    return null
  }
  if (!isBibleGraphSupported()) {
    setState({
      phase: 'idle',
      error: 'Bible Graph Data offline storage isn’t supported in this browser.',
    })
    return null
  }

  const controller = new AbortController()
  activeAbortController = controller
  setState({ phase: 'downloading', error: null })

  const cacheMode: RequestCache = options?.rebuild ? 'reload' : 'default'

  try {
    const endpoints = ['people.json', 'places.json', 'events.json', 'groups.json'] as const
    const responses = await Promise.all(
      endpoints.map(async (file) => {
        const res = await fetch(`${THEOGRAPHIC_API_BASE}/${file}`, {
          signal: controller.signal,
          cache: cacheMode,
        })
        if (!res.ok) {
          throw new Error(`Could not download ${file} (${res.status}).`)
        }
        return res.text()
      }),
    )

    const [peopleRaw, placesRaw, eventsRaw, groupsRaw] = responses
    const peopleJson = JSON.parse(peopleRaw) as Partial<ApiDatasetPeople>
    const placesJson = JSON.parse(placesRaw) as Partial<ApiDatasetPlaces>
    const eventsJson = JSON.parse(eventsRaw) as Partial<ApiDatasetEvents>
    const groupsJson = JSON.parse(groupsRaw) as Partial<ApiDatasetPeopleGroups>

    if (
      !Array.isArray(peopleJson.people) ||
      !Array.isArray(placesJson.places) ||
      !Array.isArray(eventsJson.events)
    ) {
      throw new Error('Downloaded Bible Graph directory was incomplete.')
    }

    const encoder = new TextEncoder()
    const byteLength =
      encoder.encode(peopleRaw).byteLength +
      encoder.encode(placesRaw).byteLength +
      encoder.encode(eventsRaw).byteLength +
      encoder.encode(groupsRaw).byteLength

    const record: OfflineBibleGraphDirectory = {
      key: BIBLE_GRAPH_DIRECTORY_KEY,
      version: BIBLE_GRAPH_DATASET_VERSION,
      people: peopleJson.people,
      places: placesJson.places,
      events: eventsJson.events,
      groups: Array.isArray(groupsJson.groups) ? groupsJson.groups : [],
      byteLength,
      downloadedAt: Date.now(),
    }

    await putBibleGraphDirectory(record)
    writeEnabledPreference(true)
    queryClient.setQueryData(BIBLE_GRAPH_DIRECTORY_QUERY_KEY, record)
    setState({ phase: 'idle', enabled: true, error: null })
    return record
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      setState({ phase: 'idle', error: null })
      return null
    }
    setState({
      phase: 'idle',
      error:
        err instanceof Error ? err.message : 'Could not download Bible Graph Data.',
    })
    return null
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null
    }
  }
}

/** Deletes all cached Bible Graph directory and entity records and disables the add-on. */
export async function removeBibleGraphData(): Promise<void> {
  cancelBibleGraphDownload()
  setState({ phase: 'clearing', error: null })
  try {
    await clearBibleGraphData()
    writeEnabledPreference(false)
    queryClient.setQueryData(BIBLE_GRAPH_DIRECTORY_QUERY_KEY, null)
    void queryClient.invalidateQueries({ queryKey: ['bible-graph-chapter'] })
    void queryClient.invalidateQueries({ queryKey: ['bible-graph-entity'] })
    setState({ phase: 'idle', enabled: false, error: null })
  } catch (err) {
    setState({
      phase: 'idle',
      error: err instanceof Error ? err.message : 'Could not remove Bible Graph Data.',
    })
  }
}

/**
 * Fetches People, Places, and Events for a single Bible chapter offline-first
 * from IndexedDB with automatic write-through caching.
 */
export async function fetchTheographicChapter(
  bookId: string,
  chapter: number,
): Promise<ApiDatasetEntityChapterData | null> {
  const normalizedBook = bookId.toUpperCase()
  const cacheKey = `chapter:${normalizedBook}:${chapter}`
  const cached = await getBibleGraphCacheEntry<ApiDatasetEntityChapterData>(cacheKey)
  if (cached) return cached

  try {
    const response = (await bibleApi.getDatasetBookChapter(
      THEOGRAPHIC_DATASET_ID,
      normalizedBook,
      chapter,
    )) as ApiDatasetEntityBookChapter | null

    const chapterData = response?.chapter
    if (!chapterData || !Array.isArray(chapterData.people)) {
      return null
    }

    void putBibleGraphCacheEntry(cacheKey, chapterData)
    return chapterData
  } catch {
    return null
  }
}

export type TheographicEntityPayload =
  | { type: 'people'; data: DatasetPerson }
  | { type: 'places'; data: DatasetPlace }
  | { type: 'events'; data: DatasetEvent }
  | { type: 'groups'; data: DatasetPeopleGroup }

/**
 * Fetches a full Theographic entity record (`people`, `places`, `events`, or `groups`)
 * offline-first from IndexedDB with automatic write-through caching.
 */
export async function fetchTheographicEntity(
  type: BibleGraphEntityType,
  id: string,
): Promise<TheographicEntityPayload | null> {
  const cacheKey = `entity:${type}:${id}`
  const cached = await getBibleGraphCacheEntry<TheographicEntityPayload>(cacheKey)
  if (cached) return cached

  let payload: TheographicEntityPayload | null = null
  if (type === 'people') {
    const res: ApiDatasetPerson = await bibleApi.getDatasetPerson(THEOGRAPHIC_DATASET_ID, id)
    if (res?.person) payload = { type: 'people', data: res.person }
  } else if (type === 'places') {
    const res: ApiDatasetPlace = await bibleApi.getDatasetPlace(THEOGRAPHIC_DATASET_ID, id)
    if (res?.place) payload = { type: 'places', data: res.place }
  } else if (type === 'events') {
    const res: ApiDatasetEvent = await bibleApi.getDatasetEvent(THEOGRAPHIC_DATASET_ID, id)
    if (res?.event) payload = { type: 'events', data: res.event }
  } else if (type === 'groups') {
    const res: ApiDatasetPeopleGroup = await bibleApi.getDatasetPeopleGroup(
      THEOGRAPHIC_DATASET_ID,
      id,
    )
    if (res?.group) payload = { type: 'groups', data: res.group }
  }

  if (payload) {
    void putBibleGraphCacheEntry(cacheKey, payload)
  }
  return payload
}

/**
 * Converts an ISO 8601 astronomical year (where `0` = 1 BC, `-4003` = 4004 BC)
 * into a human-readable BC/AD label.
 */
export function formatAstronomicalYear(year: number): string {
  if (!Number.isFinite(year)) return ''
  if (year <= 0) {
    return `${1 - year} BC`
  }
  return `AD ${year}`
}

/** Parses the numeric astronomical year from a Theographic `startDate` string (e.g. `"-4003"`, `"0030-04-04"`, `"29"`). */
export function parseEventStartYear(startDate?: string): number | null {
  if (!startDate) return null
  const match = startDate.trim().match(/^(-?\d+)/)
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  return Number.isFinite(year) ? year : null
}

/** Formats a Theographic `startDate` into a concise BC/AD string. */
export function formatEventStartDate(startDate?: string): string | null {
  const year = parseEventStartYear(startDate)
  if (year === null) return null
  return formatAstronomicalYear(year)
}

/** Formats an ISO-like Theographic duration string (e.g. `"1D"`, `"40Y"`, `"3M"`) for display. */
export function formatEventDuration(duration?: string): string | null {
  if (!duration) return null
  const trimmed = duration.trim().toUpperCase()
  const match = trimmed.match(/^(\d+)([YMWD])$/)
  if (!match) return duration
  const count = Number.parseInt(match[1], 10)
  const unitMap: Record<string, [string, string]> = {
    Y: ['year', 'years'],
    M: ['month', 'months'],
    W: ['week', 'weeks'],
    D: ['day', 'days'],
  }
  const unit = unitMap[match[2]]
  if (!unit) return duration
  return `${count} ${count === 1 ? unit[0] : unit[1]}`
}

/** Maps a Theographic event's `startDate` into a high-level biblical era for timeline grouping. */
export function getBiblicalEraForDate(startDate?: string): Exclude<BiblicalEraId, 'all'> {
  const year = parseEventStartYear(startDate)
  if (year === null) return 'patriarchs'
  if (year < -1499) return 'patriarchs'
  if (year < -1379) return 'exodus'
  if (year < -1054) return 'judges'
  if (year < -973) return 'united-kingdom'
  if (year < -585) return 'divided-kingdom'
  if (year < -9) return 'exile-return'
  if (year <= 30) return 'life-of-jesus'
  return 'early-church'
}

/**
 * Splits and lightly sanitizes 1897 Easton's Bible Dictionary entries.
 * Theographic returns each entry as a single string containing `\n\n` paragraph breaks;
 * splitting before normalizing whitespace preserves the original paragraph structure.
 */
export function parseEastonParagraphs(entries?: readonly string[]): string[] {
  if (!entries || entries.length === 0) return []
  const paragraphs: string[] = []
  for (const entry of entries) {
    if (!entry) continue
    const cleanedEntry = entry.replace(/^\s*'=+\s*/, '')
    for (const part of cleanedEntry.split(/\r?\n+/)) {
      const normalized = part.replace(/\s+/g, ' ').trim()
      if (normalized) paragraphs.push(normalized)
    }
  }
  return paragraphs
}

/** Formats a Theographic `VerseRef` into a clean display reference such as `"Matthew 13:54–58"`. */
export function formatVerseRefLabel(ref: VerseRef): string {
  const bookName = getBibleBook(ref.book)?.name ?? ref.book
  if (ref.endChapter && ref.endChapter !== ref.chapter && ref.endVerse) {
    return `${bookName} ${ref.chapter}:${ref.verse}–${ref.endChapter}:${ref.endVerse}`
  }
  if (ref.endVerse && ref.endVerse > ref.verse) {
    return `${bookName} ${ref.chapter}:${ref.verse}–${ref.endVerse}`
  }
  return `${bookName} ${ref.chapter}:${ref.verse}`
}

/** Extracts entities appearing in a specific set of verse numbers from a chapter's Theographic data. */
export function getEntitiesForVerses(
  chapterData: ApiDatasetEntityChapterData | null | undefined,
  verses: readonly number[],
): VerseGraphEntityChip[] {
  if (!chapterData || verses.length === 0) return []
  const verseSet = new Set(verses)
  const chips: VerseGraphEntityChip[] = []

  for (const person of chapterData.people) {
    if (person.verses.some((v) => verseSet.has(v))) {
      chips.push({
        type: 'people',
        id: person.id,
        name: person.name,
        subtitle: person.gender,
      })
    }
  }
  for (const place of chapterData.places) {
    if (place.verses.some((v) => verseSet.has(v))) {
      chips.push({
        type: 'places',
        id: place.id,
        name: place.name,
        subtitle: place.featureType,
      })
    }
  }
  for (const event of chapterData.events) {
    if (event.verses.some((v) => verseSet.has(v))) {
      chips.push({
        type: 'events',
        id: event.id,
        name: event.name,
        subtitle: formatEventStartDate(event.startDate) ?? undefined,
      })
    }
  }
  return chips
}

/** Ranks People, Places, Events, and Groups from the local offline directory against a user query. */
export interface GraphSearchContextLookupEntry {
  canonicalName: string
  nameLower: string
  akaLower: readonly string[]
  subtitle: string
  contextLower: string
  refs: number
}

export function searchBibleGraphDirectory(
  directory: OfflineBibleGraphDirectory | null | undefined,
  rawQuery: string,
  limit = 8,
  contextIndex?: ReadonlyMap<string, GraphSearchContextLookupEntry>,
): BibleGraphSearchMatch[] {
  if (!directory) return []
  const query = rawQuery.trim().toLowerCase()
  if (query.length < 2) return []
  const queryTokens = query.includes(' ') ? query.split(/\s+/).filter(Boolean).slice(0, 4) : []

  const scored: Array<{ score: number; match: BibleGraphSearchMatch }> = []

  const scoreCandidate = (
    name: string,
    refCount: number,
    ctx?: GraphSearchContextLookupEntry,
  ): number => {
    const lower = ctx ? ctx.nameLower : name.toLowerCase()
    const boost = Math.min(refCount, 500) + (ctx ? 35 : 0)
    if (lower === query || lower.startsWith(`${query} (`)) return 1000 + boost
    if (lower.startsWith(query)) return 600 + Math.min(refCount, 400) + (ctx ? 35 : 0)
    if (lower.includes(` ${query}`)) return 400 + Math.min(refCount, 300) + (ctx ? 25 : 0)
    if (lower.includes(query)) return 150 + Math.min(refCount, 200) + (ctx ? 20 : 0)

    if (ctx) {
      let aliasScore = 0
      for (let i = 0; i < ctx.akaLower.length; i += 1) {
        const alias = ctx.akaLower[i]!
        if (alias === query) aliasScore = Math.max(aliasScore, 880 + Math.min(refCount, 300))
        else if (alias.startsWith(query)) aliasScore = Math.max(aliasScore, 540 + Math.min(refCount, 250))
        else if (alias.includes(query)) aliasScore = Math.max(aliasScore, 180 + Math.min(refCount, 150))
      }
      if (aliasScore > 0) return aliasScore

      if (queryTokens.length >= 2) {
        for (let i = 0; i < queryTokens.length; i += 1) {
          if (!ctx.contextLower.includes(queryTokens[i]!)) return 0
        }
        const firstInName =
          lower.startsWith(queryTokens[0]!) || lower.includes(` ${queryTokens[0]!}`)
        return (firstInName ? 520 : 260) + Math.min(refCount, 250)
      }
    }
    return 0
  }

  for (const p of directory.people) {
    const ctx = contextIndex?.get(p.id)
    const displayName = ctx?.canonicalName ?? p.name
    const score = scoreCandidate(displayName, p.numberOfReferences, ctx)
    if (score > 0) {
      const fallbackSubtitle =
        p.numberOfReferences > 0
          ? `Person · ${p.numberOfReferences} ${p.numberOfReferences === 1 ? 'ref' : 'refs'}`
          : p.gender
            ? `Person · ${p.gender}`
            : 'Person'
      scored.push({
        score,
        match: {
          type: 'people',
          id: p.id,
          name: displayName,
          subtitle: ctx?.subtitle ?? fallbackSubtitle,
          referenceCount: p.numberOfReferences,
        },
      })
    }
  }

  for (const pl of directory.places) {
    const ctx = contextIndex?.get(pl.id)
    const displayName = ctx?.canonicalName ?? pl.name
    const score = scoreCandidate(displayName, pl.numberOfReferences, ctx)
    if (score > 0) {
      const fallbackSubtitle = pl.featureType
        ? pl.numberOfReferences > 0
          ? `${pl.featureType} · ${pl.numberOfReferences} ${pl.numberOfReferences === 1 ? 'ref' : 'refs'}`
          : pl.featureType
        : 'Place'
      scored.push({
        score,
        match: {
          type: 'places',
          id: pl.id,
          name: displayName,
          subtitle: ctx?.subtitle ?? fallbackSubtitle,
          referenceCount: pl.numberOfReferences,
        },
      })
    }
  }

  for (const ev of directory.events) {
    const ctx = contextIndex?.get(ev.id)
    const displayName = ctx?.canonicalName ?? ev.name
    const score = scoreCandidate(displayName, ev.numberOfReferences, ctx)
    if (score > 0) {
      const dateLabel = formatEventStartDate(ev.startDate)
      scored.push({
        score,
        match: {
          type: 'events',
          id: ev.id,
          name: displayName,
          subtitle: ctx?.subtitle ?? (dateLabel ? `Event · ${dateLabel}` : 'Event'),
          referenceCount: ev.numberOfReferences,
        },
      })
    }
  }

  for (const gr of directory.groups) {
    const ctx = contextIndex?.get(gr.id)
    const displayName = ctx?.canonicalName ?? gr.name
    const score = scoreCandidate(displayName, gr.numberOfMembers * 5, ctx)
    if (score > 0) {
      scored.push({
        score,
        match: {
          type: 'groups',
          id: gr.id,
          name: displayName,
          subtitle:
            ctx?.subtitle ??
            (gr.numberOfMembers > 0
              ? `Group · ${gr.numberOfMembers} members`
              : 'People Group'),
          referenceCount: gr.numberOfMembers,
        },
      })
    }
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map((item) => item.match)
}

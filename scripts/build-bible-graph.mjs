#!/usr/bin/env node
/**
 * Builds the comprehensive Bible Graph Explorer dataset (`public/graph/bible-graph-v2.json`)
 * from the Theographic Bible Metadata API.
 *
 * Includes:
 *   - 4 node types: People, Events, Locations (with GPS lat/lng), and Groups (tribes, sects, apostles)
 *   - All curated edges:
 *       ep  (Event ↔ Person participant)
 *       el  (Event ↔ Location setting)
 *       eg  (Event ↔ Group)
 *       gm  (Person ↔ Group membership)
 *       fam (Person ↔ Person: parent, spouse, sibling)
 *       seq (Event → Event curated predecessor narrative chain)
 *       arc (Event → Event partOf story arc hierarchy)
 *       bio (Person ↔ Location: born, died)
 *       loc (Location ↔ Location: rootPlace containment)
 *   - Per-node Bible book codes (`books`) for instant book/testament filtering
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT_DIR, 'node_modules', '.cache', 'devo-semantic')
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'graph')
const OUTPUT_PATH = path.join(OUTPUT_DIR, 'bible-graph-v2.json')

const THEOGRAPHIC_API_BASE = 'https://bible.helloao.org/api/d/theographic'
const FETCH_CONCURRENCY = 16

function parseEventStartYear(startDate) {
  if (!startDate) return null
  const match = String(startDate).trim().match(/^(-?\d+)/)
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  return Number.isFinite(year) ? year : null
}

function formatAstronomicalYear(year) {
  if (!Number.isFinite(year)) return ''
  if (year <= 0) return `${1 - year} BC`
  return `AD ${year}`
}

function getBiblicalEraForYear(year) {
  if (year === null || !Number.isFinite(year)) return 'patriarchs'
  if (year < -1499) return 'patriarchs'
  if (year < -1379) return 'exodus'
  if (year < -1054) return 'judges'
  if (year < -973) return 'united-kingdom'
  if (year < -585) return 'divided-kingdom'
  if (year < -9) return 'exile-return'
  if (year <= 30) return 'life-of-jesus'
  return 'early-church'
}

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastErr = null
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      return await res.json()
    } catch (err) {
      lastErr = err
      await new Promise((resolve) => setTimeout(resolve, 350 * (i + 1)))
    }
  }
  throw lastErr
}

async function mapConcurrent(items, concurrency, fn) {
  const results = new Array(items.length)
  let nextIdx = 0
  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++
      results[idx] = await fn(items[idx], idx)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
  return results
}

async function readCacheJson(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

async function loadAllEvents() {
  const cachePath = path.join(CACHE_DIR, 'theographic-events-details.json')
  const cached = await readCacheJson(cachePath)
  if (Array.isArray(cached) && cached.length > 0) {
    console.log(`Loaded ${cached.length} events from cache.`)
    return cached
  }

  console.log('Fetching events directory from Theographic API…')
  const listJson = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/events.json`)
  const summaries = listJson.events ?? []
  const details = await mapConcurrent(summaries, FETCH_CONCURRENCY, async (ev) => {
    const res = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/events/${ev.id}.json`)
    return res.event
  })
  const valid = details.filter(Boolean)
  await fs.mkdir(CACHE_DIR, { recursive: true })
  await fs.writeFile(cachePath, JSON.stringify(valid), 'utf8')
  return valid
}

async function loadEntityDetails(kind, ids) {
  const cachePath = path.join(CACHE_DIR, `theographic-${kind}-graph-details.json`)
  const cached = (await readCacheJson(cachePath)) ?? {}
  const missing = ids.filter((id) => !cached[id])

  if (missing.length > 0) {
    console.log(`Fetching ${missing.length} ${kind} detail records from Theographic API…`)
    const field = kind === 'people' ? 'person' : kind === 'places' ? 'place' : 'group'
    await mapConcurrent(missing, FETCH_CONCURRENCY, async (id) => {
      try {
        const res = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/${kind}/${id}.json`)
        if (res?.[field]) {
          cached[id] = res[field]
        }
      } catch (err) {
        console.warn(`Warning: failed to fetch ${kind}/${id}:`, err.message)
      }
    })
    await fs.mkdir(CACHE_DIR, { recursive: true })
    await fs.writeFile(cachePath, JSON.stringify(cached), 'utf8')
  } else {
    console.log(`Loaded ${ids.length} ${kind} details from cache.`)
  }
  return cached
}

function pickDominantEra(eraCounts) {
  let bestEra = 'patriarchs'
  let bestCount = -1
  for (const [era, count] of eraCounts.entries()) {
    if (count > bestCount) {
      bestCount = count
      bestEra = era
    }
  }
  return bestEra
}

function extractUniqueBooks(references) {
  if (!Array.isArray(references) || references.length === 0) return []
  const seen = new Set()
  const books = []
  for (const ref of references) {
    if (ref?.book && !seen.has(ref.book)) {
      seen.add(ref.book)
      books.push(ref.book)
    }
  }
  return books
}

async function main() {
  const events = await loadAllEvents()

  const eventIdSet = new Set(events.map((e) => e.id))
  const personMeta = new Map()
  const placeMeta = new Map()
  const groupMeta = new Map()

  const touchMeta = (map, id, name, era) => {
    let entry = map.get(id)
    if (!entry) {
      entry = { id, name: name ?? id, eraCounts: new Map(), eventCount: 0 }
      map.set(id, entry)
    }
    if (era) {
      entry.eventCount += 1
      entry.eraCounts.set(era, (entry.eraCounts.get(era) ?? 0) + 1)
    }
    return entry
  }

  for (const ev of events) {
    const year = parseEventStartYear(ev.startDate)
    const era = getBiblicalEraForYear(year)

    for (const p of ev.participants ?? []) {
      if (p?.id) touchMeta(personMeta, p.id, p.name, era)
    }
    for (const loc of ev.locations ?? []) {
      if (loc?.id) touchMeta(placeMeta, loc.id, loc.name, era)
    }
    for (const gr of ev.groups ?? []) {
      if (gr?.id) touchMeta(groupMeta, gr.id, gr.name, era)
    }
  }

  const personIds = [...personMeta.keys()]
  const personIdSet = new Set(personIds)

  // Fetch people details first so we can also discover any birthPlace/deathPlace & memberOf groups
  const peopleDetails = await loadEntityDetails('people', personIds)

  for (const [pId, detail] of Object.entries(peopleDetails)) {
    if (!detail || !personIdSet.has(pId)) continue
    const pEra = pickDominantEra(personMeta.get(pId).eraCounts)
    for (const locRef of [detail.birthPlace, detail.deathPlace]) {
      if (locRef?.id && !placeMeta.has(locRef.id)) {
        touchMeta(placeMeta, locRef.id, locRef.name, pEra)
      }
    }
    for (const gr of detail.memberOf ?? []) {
      if (gr?.id && !groupMeta.has(gr.id)) {
        touchMeta(groupMeta, gr.id, gr.name, pEra)
      }
    }
  }

  // Fetch place details and discover any missing rootPlace parents (one pass)
  let placeIds = [...placeMeta.keys()]
  let placesDetails = await loadEntityDetails('places', placeIds)
  const extraRootPlaceIds = []
  for (const [plId, detail] of Object.entries(placesDetails)) {
    if (!detail || !placeMeta.has(plId)) continue
    const rootRef = detail.rootPlace
    if (rootRef?.id && !placeMeta.has(rootRef.id)) {
      const plEra = pickDominantEra(placeMeta.get(plId).eraCounts)
      touchMeta(placeMeta, rootRef.id, rootRef.name, plEra)
      extraRootPlaceIds.push(rootRef.id)
    }
  }
  if (extraRootPlaceIds.length > 0) {
    placeIds = [...placeMeta.keys()]
    placesDetails = await loadEntityDetails('places', placeIds)
  }

  const groupIds = [...groupMeta.keys()]
  const groupDetails = await loadEntityDetails('groups', groupIds)

  const placeIdSet = new Set(placeMeta.keys())
  const groupIdSet = new Set(groupMeta.keys())

  const nodes = []
  const edges = []
  const edgeDedup = new Set()

  const addEdge = (source, target, kind, label) => {
    if (!source || !target || source === target) return
    const undirected = kind === 'fam' || kind === 'ep' || kind === 'el' || kind === 'eg' || kind === 'gm'
    const key = undirected
      ? `${kind}:${label ?? ''}:${[source, target].sort().join('|')}`
      : `${kind}:${label ?? ''}:${source}->${target}`
    if (edgeDedup.has(key)) return
    edgeDedup.add(key)
    const edge = { s: source, t: target, k: kind }
    if (label) edge.l = label
    edges.push(edge)
  }

  // 1. Event nodes & edges (ep, el, eg, seq, arc)
  for (const ev of events) {
    const year = parseEventStartYear(ev.startDate)
    const era = getBiblicalEraForYear(year)
    const dateLabel = year !== null ? formatAstronomicalYear(year) : undefined
    const books = extractUniqueBooks(ev.references)
    const node = {
      id: ev.id,
      type: 'event',
      name: ev.name ?? ev.id,
      era,
      refs: Array.isArray(ev.references) ? ev.references.length : 0,
    }
    if (year !== null) node.year = year
    if (dateLabel) node.sub = dateLabel
    if (books.length > 0) node.books = books
    nodes.push(node)

    for (const p of ev.participants ?? []) {
      if (p?.id && personIdSet.has(p.id)) addEdge(ev.id, p.id, 'ep')
    }
    for (const loc of ev.locations ?? []) {
      if (loc?.id && placeIdSet.has(loc.id)) addEdge(ev.id, loc.id, 'el')
    }
    for (const gr of ev.groups ?? []) {
      if (gr?.id && groupIdSet.has(gr.id)) addEdge(ev.id, gr.id, 'eg')
    }
    if (ev.predecessor?.id && eventIdSet.has(ev.predecessor.id)) {
      // Directed chronological flow: predecessor -> current event
      addEdge(ev.predecessor.id, ev.id, 'seq', 'next')
    }
    if (ev.partOf?.id && eventIdSet.has(ev.partOf.id)) {
      addEdge(ev.id, ev.partOf.id, 'arc', 'part of')
    }
  }

  // 2. Person nodes & edges (fam: parent/spouse/sibling, bio: born/died, gm: memberOf)
  for (const [id, meta] of personMeta.entries()) {
    const detail = peopleDetails[id]
    const subParts = []
    if (detail?.gender) subParts.push(detail.gender)
    if (Array.isArray(detail?.alsoCalled) && detail.alsoCalled.length > 0) {
      subParts.push(`aka ${detail.alsoCalled[0]}`)
    }
    const books = extractUniqueBooks(detail?.references)
    const year =
      typeof detail?.birthYear === 'number'
        ? detail.birthYear
        : typeof detail?.minYear === 'number'
          ? detail.minYear
          : undefined
    const node = {
      id,
      type: 'person',
      name: detail?.name ?? meta.name,
      era: pickDominantEra(meta.eraCounts),
      refs: Array.isArray(detail?.references) ? detail.references.length : meta.eventCount,
    }
    if (year !== undefined) node.year = year
    if (subParts.length > 0) node.sub = subParts.join(' · ')
    if (books.length > 0) node.books = books
    nodes.push(node)

    if (detail) {
      for (const rel of detail.father ?? []) {
        if (rel?.id && personIdSet.has(rel.id)) addEdge(rel.id, id, 'fam', 'parent')
      }
      for (const rel of detail.mother ?? []) {
        if (rel?.id && personIdSet.has(rel.id)) addEdge(rel.id, id, 'fam', 'parent')
      }
      for (const rel of detail.children ?? []) {
        if (rel?.id && personIdSet.has(rel.id)) addEdge(id, rel.id, 'fam', 'parent')
      }
      for (const rel of detail.partners ?? []) {
        if (rel?.id && personIdSet.has(rel.id)) addEdge(id, rel.id, 'fam', 'spouse')
      }
      for (const rel of [
        ...(detail.siblings ?? []),
        ...(detail.halfSiblingsSameFather ?? []),
        ...(detail.halfSiblingsSameMother ?? []),
      ]) {
        if (rel?.id && personIdSet.has(rel.id)) addEdge(id, rel.id, 'fam', 'sibling')
      }
      if (detail.birthPlace?.id && placeIdSet.has(detail.birthPlace.id)) {
        addEdge(id, detail.birthPlace.id, 'bio', 'born')
      }
      if (detail.deathPlace?.id && placeIdSet.has(detail.deathPlace.id)) {
        addEdge(id, detail.deathPlace.id, 'bio', 'died')
      }
      for (const gr of detail.memberOf ?? []) {
        if (gr?.id && groupIdSet.has(gr.id)) addEdge(id, gr.id, 'gm', 'member')
      }
    }
  }

  // 3. Location nodes (with real GPS lat/lng + rootPlace hierarchy edges)
  for (const [id, meta] of placeMeta.entries()) {
    const detail = placesDetails[id]
    const books = extractUniqueBooks(detail?.references)
    const node = {
      id,
      type: 'location',
      name: detail?.name ?? meta.name,
      era: pickDominantEra(meta.eraCounts),
      refs: Array.isArray(detail?.references) ? detail.references.length : meta.eventCount,
    }
    if (detail?.featureType) node.sub = detail.featureType
    if (
      typeof detail?.latitude === 'number' &&
      typeof detail?.longitude === 'number' &&
      Number.isFinite(detail.latitude) &&
      Number.isFinite(detail.longitude)
    ) {
      node.lat = Number(detail.latitude.toFixed(4))
      node.lng = Number(detail.longitude.toFixed(4))
    }
    if (books.length > 0) node.books = books
    nodes.push(node)

    if (detail?.rootPlace?.id && placeIdSet.has(detail.rootPlace.id)) {
      addEdge(id, detail.rootPlace.id, 'loc', 'in')
    }
  }

  // 4. People Group nodes
  for (const [id, meta] of groupMeta.entries()) {
    const detail = groupDetails[id]
    const members = Array.isArray(detail?.members) ? detail.members : []
    const bookSet = new Set()
    for (const ev of events) {
      if ((ev.groups ?? []).some((g) => g?.id === id)) {
        for (const b of extractUniqueBooks(ev.references)) bookSet.add(b)
      }
    }
    const books = [...bookSet]
    const node = {
      id,
      type: 'group',
      name: detail?.name ?? meta.name,
      era: pickDominantEra(meta.eraCounts),
      refs: members.length > 0 ? members.length : meta.eventCount,
      sub: members.length > 0 ? `${members.length} members` : 'Biblical Group',
    }
    if (books.length > 0) node.books = books
    nodes.push(node)

    for (const m of members) {
      if (m?.id && personIdSet.has(m.id)) {
        addEdge(m.id, id, 'gm', 'member')
      }
    }
  }

  const payload = {
    version: 2,
    generatedAt: new Date().toISOString(),
    nodes,
    edges,
  }

  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  const json = JSON.stringify(payload)
  await fs.writeFile(OUTPUT_PATH, json, 'utf8')

  const counts = {
    events: nodes.filter((n) => n.type === 'event').length,
    people: nodes.filter((n) => n.type === 'person').length,
    locations: nodes.filter((n) => n.type === 'location').length,
    locationsWithCoords: nodes.filter((n) => n.type === 'location' && n.lat !== undefined).length,
    groups: nodes.filter((n) => n.type === 'group').length,
    totalEdges: edges.length,
    byKind: edges.reduce((acc, e) => {
      acc[e.k] = (acc[e.k] ?? 0) + 1
      return acc
    }, {}),
  }
  console.log(
    `Wrote ${OUTPUT_PATH} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB):`,
    counts,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

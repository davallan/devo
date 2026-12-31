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
/** Minimum scripture references to include non-event canonical people directly in the graph dataset. */
const MIN_NOTABLE_PERSON_REFS = 4
/** Minimum scripture references to include non-event canonical geocoded places in the graph dataset. */
const MIN_NOTABLE_PLACE_REFS = 5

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

function getBiblicalEraForBook(book) {
  if (!book) return 'patriarchs'
  const b = String(book).toUpperCase()
  if (b === 'GEN' || b === 'JOB') return 'patriarchs'
  if (b === 'EXO' || b === 'LEV' || b === 'NUM' || b === 'DEU' || b === 'JOS') return 'exodus'
  if (b === 'JDG' || b === 'RUT') return 'judges'
  if (b === '1SA' || b === '2SA' || b === 'PSA' || b === 'PRO' || b === 'ECC' || b === 'SNG') {
    return 'united-kingdom'
  }
  if (b === 'EZR' || b === 'NEH' || b === 'EST' || b === 'HAG' || b === 'ZEC' || b === 'MAL') {
    return 'exile-return'
  }
  if (b === 'MAT' || b === 'MRK' || b === 'LUK' || b === 'JHN') return 'life-of-jesus'
  if (
    [
      'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL',
      '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
      '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
    ].includes(b)
  ) {
    return 'early-church'
  }
  return 'divided-kingdom'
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

async function loadDirectoryList(kind) {
  const cachePath = path.join(CACHE_DIR, `theographic-${kind}-list.json`)
  const cached = await readCacheJson(cachePath)
  if (Array.isArray(cached) && cached.length > 0) {
    console.log(`Loaded ${cached.length} ${kind} summaries from cache.`)
    return cached
  }
  console.log(`Fetching ${kind}.json directory from Theographic API…`)
  const res = await fetchJsonWithRetry(`${THEOGRAPHIC_API_BASE}/${kind}.json`)
  const list = Array.isArray(res?.[kind]) ? res[kind] : []
  await fs.mkdir(CACHE_DIR, { recursive: true })
  await fs.writeFile(cachePath, JSON.stringify(list), 'utf8')
  return list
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

const GENEALOGY_GROUP_IDS = new Set(['genealogy-of-jesus', 'line-of-cain'])

function cleanCanonicalAliases(primaryName, candidates) {
  const primaryLower = (primaryName ?? '').trim().toLowerCase()
  const seen = new Set([primaryLower])
  const out = []
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue
    const trimmed = raw.trim()
    if (!trimmed || trimmed.length > 42) continue
    // Skip upstream editorial notes occasionally placed in Place.aliases (e.g. '4b is just "mount"...')
    if (/^\d+[a-z]?\s+is\s+just\b/i.test(trimmed) || trimmed.includes('"')) continue
    const lower = trimmed.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    out.push(trimmed)
  }
  return out
}

function extractShortPersonDisambiguator(detail) {
  const rawDesc = Array.isArray(detail?.description)
    ? detail.description[0]
    : typeof detail?.description === 'string'
      ? detail.description
      : ''
  if (typeof rawDesc === 'string' && rawDesc.trim()) {
    const firstPara = rawDesc.trim().split(/\n+/)[0] ?? ''
    // Strip parenthetical Scripture references like (1 Kings 22:26) or (Matt. 13:55; Mark 6:3)
    const noRefs = firstPara
      .replace(/\s*\([^)]*\d+:\d+[^)]*\)/g, '')
      .replace(/\s*\(comp\.[^)]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
    const firstSentence = noRefs.split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?]+$/, '').trim() ?? ''
    if (firstSentence.length >= 6 && firstSentence.length <= 54) {
      return firstSentence
    }
    const firstClause = firstSentence.split(/[;,]|\s+—\s+/)[0]?.trim() ?? ''
    if (firstClause.length >= 6 && firstClause.length <= 54) {
      return firstClause
    }
  }
  const fatherName = detail?.father?.[0]?.name
  if (fatherName) {
    const rel = detail?.gender === 'Female' ? 'daughter of' : 'son of'
    return `${rel} ${fatherName}`
  }
  const motherName = detail?.mother?.[0]?.name
  if (motherName) {
    const rel = detail?.gender === 'Female' ? 'daughter of' : 'son of'
    return `${rel} ${motherName}`
  }
  return null
}

async function main() {
  const [events, peopleList, placesList, groupsList] = await Promise.all([
    loadAllEvents(),
    loadDirectoryList('people'),
    loadDirectoryList('places'),
    loadDirectoryList('groups'),
  ])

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

  // Expand beyond event-only seeding with strictly canonical Theographic entities:
  // all notable People (bringing in Ruth, Esther, Samuel, Nehemiah, Ezra, Timothy, Titus, etc.),
  // all notable geocoded Places, and all canonical People Groups.
  const peopleRefCount = new Map()
  for (const p of peopleList) {
    if (!p?.id) continue
    const refs = p.numberOfReferences ?? 0
    peopleRefCount.set(p.id, refs)
    if (refs >= MIN_NOTABLE_PERSON_REFS) {
      touchMeta(personMeta, p.id, p.name, null)
    }
  }
  for (const pl of placesList) {
    if (
      pl?.id &&
      (pl.numberOfReferences ?? 0) >= MIN_NOTABLE_PLACE_REFS &&
      typeof pl.latitude === 'number' &&
      typeof pl.longitude === 'number'
    ) {
      touchMeta(placeMeta, pl.id, pl.name, null)
    }
  }
  for (const gr of groupsList) {
    if (gr?.id) {
      touchMeta(groupMeta, gr.id, gr.name, null)
    }
  }

  // Fetch all 23 canonical group details first so genealogical groups (Genealogy of Jesus,
  // Line of Cain) include 100% of their canonical members instead of breaking lineage chains.
  const groupIds = [...groupMeta.keys()]
  const groupDetails = await loadEntityDetails('groups', groupIds)

  const genealogySeedIds = new Set()
  for (const gId of GENEALOGY_GROUP_IDS) {
    const gDetail = groupDetails[gId]
    for (const m of gDetail?.members ?? []) {
      if (m?.id) {
        genealogySeedIds.add(m.id)
        touchMeta(personMeta, m.id, m.name, null)
      }
    }
  }

  // Fetch people details and perform:
  // 1) A 1-pass family bridge for notable relatives (>= 2 refs)
  // 2) Full parent-chain closure for Genealogy of Jesus & Line of Cain members
  let personIds = [...personMeta.keys()]
  let peopleDetails = await loadEntityDetails('people', personIds)

  const extraFamilyIds = []
  for (const pId of personIds) {
    const detail = peopleDetails[pId]
    if (!detail) continue
    const familyRefs = [
      ...(detail.father ?? []),
      ...(detail.mother ?? []),
      ...(detail.children ?? []),
      ...(detail.partners ?? []),
    ]
    for (const rel of familyRefs) {
      if (rel?.id && !personMeta.has(rel.id) && (peopleRefCount.get(rel.id) ?? 0) >= 2) {
        touchMeta(personMeta, rel.id, rel.name, null)
        extraFamilyIds.push(rel.id)
      }
    }
  }
  if (extraFamilyIds.length > 0) {
    personIds = [...personMeta.keys()]
    peopleDetails = await loadEntityDetails('people', personIds)
  }

  // Ensure no parent link inside Genealogy of Jesus or Line of Cain is truncated
  let frontier = [...genealogySeedIds]
  for (let pass = 0; pass < 6 && frontier.length > 0; pass += 1) {
    const newlyAdded = []
    for (const pId of frontier) {
      const detail = peopleDetails[pId]
      if (!detail) continue
      for (const rel of [...(detail.father ?? []), ...(detail.mother ?? [])]) {
        if (rel?.id && !personMeta.has(rel.id)) {
          touchMeta(personMeta, rel.id, rel.name, null)
          newlyAdded.push(rel.id)
        }
      }
    }
    if (newlyAdded.length === 0) break
    personIds = [...personMeta.keys()]
    peopleDetails = await loadEntityDetails('people', personIds)
    frontier = newlyAdded
  }

  const personIdSet = new Set(personIds)

  for (const [pId, detail] of Object.entries(peopleDetails)) {
    if (!detail || !personIdSet.has(pId)) continue
    const pMeta = personMeta.get(pId)
    const fallbackYear =
      typeof detail.birthYear === 'number'
        ? detail.birthYear
        : typeof detail.minYear === 'number'
          ? detail.minYear
          : null
    const pEra =
      pMeta.eraCounts.size > 0
        ? pickDominantEra(pMeta.eraCounts)
        : fallbackYear !== null
          ? getBiblicalEraForYear(fallbackYear)
          : getBiblicalEraForBook(extractUniqueBooks(detail.references)[0])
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

  // Fetch place details and discover any missing rootPlace / duplicateOf anchor sites (one pass)
  let placeIds = [...placeMeta.keys()]
  let placesDetails = await loadEntityDetails('places', placeIds)
  const extraPlaceIds = []
  for (const [plId, detail] of Object.entries(placesDetails)) {
    if (!detail || !placeMeta.has(plId)) continue
    for (const linkedRef of [detail.rootPlace, detail.duplicateOf]) {
      if (linkedRef?.id && !placeMeta.has(linkedRef.id)) {
        const plMeta = placeMeta.get(plId)
        const plEra =
          plMeta.eraCounts.size > 0
            ? pickDominantEra(plMeta.eraCounts)
            : getBiblicalEraForBook(extractUniqueBooks(detail.references)[0])
        touchMeta(placeMeta, linkedRef.id, linkedRef.name, plEra)
        extraPlaceIds.push(linkedRef.id)
      }
    }
  }
  if (extraPlaceIds.length > 0) {
    placeIds = [...placeMeta.keys()]
    placesDetails = await loadEntityDetails('places', placeIds)
  }

  const placeIdSet = new Set(placeMeta.keys())
  const groupIdSet = new Set(groupMeta.keys())

  const nodes = []
  const edges = []
  const edgeDedup = new Set()

  const addEdge = (source, target, kind, label) => {
    if (!source || !target || source === target) return
    const undirected =
      kind === 'fam' ||
      kind === 'ep' ||
      kind === 'el' ||
      kind === 'eg' ||
      kind === 'gm' ||
      (kind === 'loc' && label === 'same-as')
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

  // Count duplicate person names so colliding entries get concise canonical disambiguators
  const personNameCounts = new Map()
  for (const [id, meta] of personMeta.entries()) {
    const nameKey = (peopleDetails[id]?.name ?? meta.name ?? '').trim().toLowerCase()
    personNameCounts.set(nameKey, (personNameCounts.get(nameKey) ?? 0) + 1)
  }

  // 2. Person nodes & edges (fam: parent/spouse/sibling, bio: born/died, gm: memberOf)
  for (const [id, meta] of personMeta.entries()) {
    const detail = peopleDetails[id]
    const displayName = detail?.name ?? meta.name
    const isDuplicateName = (personNameCounts.get(displayName.trim().toLowerCase()) ?? 0) > 1
    const aliases = cleanCanonicalAliases(displayName, detail?.alsoCalled ?? [])
    const subParts = []
    if (detail?.gender) subParts.push(detail.gender)
    if (aliases.length > 0) {
      subParts.push(`aka ${aliases[0]}`)
    }
    if (isDuplicateName) {
      const disambiguator = extractShortPersonDisambiguator(detail)
      if (disambiguator) {
        subParts.push(disambiguator)
      }
    }
    const books = extractUniqueBooks(detail?.references)
    const year =
      typeof detail?.birthYear === 'number'
        ? detail.birthYear
        : typeof detail?.minYear === 'number'
          ? detail.minYear
          : undefined
    const era =
      meta.eraCounts.size > 0
        ? pickDominantEra(meta.eraCounts)
        : year !== undefined
          ? getBiblicalEraForYear(year)
          : getBiblicalEraForBook(books[0])
    const node = {
      id,
      type: 'person',
      name: displayName,
      era,
      refs: Array.isArray(detail?.references) ? detail.references.length : meta.eventCount,
    }
    if (year !== undefined) node.year = year
    if (subParts.length > 0) node.sub = subParts.join(' · ')
    if (aliases.length > 0) node.aka = aliases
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

  // 3. Location nodes (with real GPS lat/lng + rootPlace & duplicateOf edges + canonical aliases)
  for (const [id, meta] of placeMeta.entries()) {
    const detail = placesDetails[id]
    const displayName = detail?.name ?? meta.name
    const aliases = cleanCanonicalAliases(displayName, [
      ...(Array.isArray(detail?.aliases) ? detail.aliases : []),
      detail?.kjvName,
      detail?.esvName,
    ])
    const books = extractUniqueBooks(detail?.references)
    const era =
      meta.eraCounts.size > 0
        ? pickDominantEra(meta.eraCounts)
        : getBiblicalEraForBook(books[0])
    const node = {
      id,
      type: 'location',
      name: displayName,
      era,
      refs: Array.isArray(detail?.references) ? detail.references.length : meta.eventCount,
    }
    if (detail?.featureType) {
      node.sub = detail.featureSubType
        ? `${detail.featureType} · ${detail.featureSubType}`
        : detail.featureType
    }
    if (aliases.length > 0) node.aka = aliases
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
      addEdge(id, detail.rootPlace.id, 'loc', 'anchor')
    }
    if (detail?.duplicateOf?.id && placeIdSet.has(detail.duplicateOf.id)) {
      addEdge(id, detail.duplicateOf.id, 'loc', 'same-as')
    }
  }

  // 4. People Group nodes
  for (const [id, meta] of groupMeta.entries()) {
    const detail = groupDetails[id]
    const members = Array.isArray(detail?.members) ? detail.members : []
    const bookSet = new Set(extractUniqueBooks(detail?.references))
    for (const ev of events) {
      if ((ev.groups ?? []).some((g) => g?.id === id)) {
        for (const b of extractUniqueBooks(ev.references)) bookSet.add(b)
      }
    }
    const books = [...bookSet]
    const era =
      meta.eraCounts.size > 0
        ? pickDominantEra(meta.eraCounts)
        : getBiblicalEraForBook(books[0])
    const node = {
      id,
      type: 'group',
      name: detail?.name ?? meta.name,
      era,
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

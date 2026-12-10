import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'

export interface EsvPassageResult {
  canonical: string
  passagesHtml: string[]
}

const LEGACY_CACHE_PREFIX = 'devo:esv:v1:'
const DAY_CACHE_KEY = 'devo:esv:day_cache:v1'
const USER_KEY_STORAGE = 'devo:esv_api_key'

interface DayPassageCache {
  dateKey: string
  passages: Record<string, EsvPassageResult>
}

function clearLegacyEsvCache(): void {
  if (typeof window === 'undefined') return
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(LEGACY_CACHE_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

function readDayCache(): DayPassageCache | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(DAY_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DayPassageCache>
    if (typeof parsed.dateKey !== 'string' || !parsed.passages || typeof parsed.passages !== 'object') {
      window.localStorage.removeItem(DAY_CACHE_KEY)
      return null
    }
    return {
      dateKey: parsed.dateKey,
      passages: parsed.passages,
    }
  } catch {
    window.localStorage.removeItem(DAY_CACHE_KEY)
    return null
  }
}

function writeDayCache(cache: DayPassageCache): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DAY_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Ensures the persistent ESV cache only retains passages for the active dateKey
 * so we stay within ESV.org caching limits when the day selection changes.
 */
export function ensureDayCache(dateKey: string): void {
  clearLegacyEsvCache()
  const existing = readDayCache()
  if (existing && existing.dateKey !== dateKey) {
    writeDayCache({ dateKey, passages: {} })
  }
}

function getDayCachedPassage(dateKey: string, reference: string): EsvPassageResult | null {
  const cache = readDayCache()
  if (!cache || cache.dateKey !== dateKey) return null
  return cache.passages[reference] ?? null
}

function setDayCachedPassage(dateKey: string, reference: string, result: EsvPassageResult): void {
  const existing = readDayCache()
  const next: DayPassageCache =
    existing && existing.dateKey === dateKey
      ? { dateKey, passages: { ...existing.passages, [reference]: result } }
      : { dateKey, passages: { [reference]: result } }
  writeDayCache(next)
}

export function getLocalEsvApiKey(): string {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(USER_KEY_STORAGE)?.trim() ?? ''
}

export function getStoredEsvApiKey(): string {
  const localKey = getLocalEsvApiKey()
  if (localKey) return localKey
  return (import.meta.env.VITE_ESV_API_KEY as string | undefined)?.trim() ?? ''
}

export function setStoredEsvApiKey(key: string): void {
  if (typeof window === 'undefined') return
  const trimmed = key.trim()
  if (trimmed) {
    window.localStorage.setItem(USER_KEY_STORAGE, trimmed)
  } else {
    window.localStorage.removeItem(USER_KEY_STORAGE)
  }
}

export async function persistEsvApiKey(key: string, userId?: string | null): Promise<void> {
  const trimmed = key.trim()
  setStoredEsvApiKey(trimmed)
  if (!db || !userId) return
  try {
    await setDoc(
      doc(db, 'users', userId, 'settings', 'preferences'),
      {
        esvApiKey: trimmed,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  } catch (err) {
    console.error('Failed to persist ESV API key:', err)
  }
}

export async function fetchEsvPassage(
  reference: string,
  dateKey?: string,
  overrideKey?: string,
): Promise<EsvPassageResult> {
  const apiKey = overrideKey?.trim() || getStoredEsvApiKey()
  if (!apiKey) {
    throw new Error('ESV_API_KEY_MISSING')
  }

  if (dateKey) {
    const cached = getDayCachedPassage(dateKey, reference)
    if (cached) {
      return cached
    }
  }

  const params = new URLSearchParams({
    q: reference,
    'include-passage-references': 'false',
    'include-verse-numbers': 'true',
    'include-first-verse-numbers': 'true',
    'include-footnotes': 'false',
    'include-headings': 'true',
    'include-short-copyright': 'true',
    'include-audio-link': 'false',
  })

  const response = await fetch(`https://api.esv.org/v3/passage/html/?${params.toString()}`, {
    headers: {
      Authorization: `Token ${apiKey}`,
    },
  })

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('ESV_API_KEY_INVALID')
    }
    throw new Error(`ESV API error (${response.status})`)
  }

  const data = (await response.json()) as {
    canonical: string
    passages: string[]
  }

  const result: EsvPassageResult = {
    canonical: data.canonical || reference,
    passagesHtml: data.passages || [],
  }

  if (dateKey && result.passagesHtml.length > 0) {
    setDayCachedPassage(dateKey, reference, result)
  }

  return result
}

export interface ExtractedVerse {
  reference: string
  text: string
  nodes: Text[]
  chapter: number
  verse: number
}

function isIgnoredEsvNode(el: Element): boolean {
  const tag = el.tagName
  if (tag === 'H2' || tag === 'H3' || tag === 'H4') return true
  if (tag === 'P') {
    if (el.classList.contains('copyright')) return true
    if (el.querySelector('a.copyright, a[href*="esv.org"]')) return true
  }
  return false
}

function parseCanonicalBookAndChapter(canonical: string): { book: string; chapter: number } {
  const match = canonical.trim().match(/^(.+?)\s+(\d+)(?:[:\-–].*)?$/)
  if (match) {
    return { book: match[1].trim(), chapter: Number.parseInt(match[2], 10) || 1 }
  }
  return { book: canonical.trim(), chapter: 1 }
}

function parseMarkerIds(
  el: Element,
  currentChapter: number,
  currentVerse: number,
): { chapter: number; verse: number } {
  const idMatch = el.id?.match(/^v\d{2}(\d{3})(\d{3})/)
  if (idMatch) {
    return {
      chapter: Number.parseInt(idMatch[1], 10) || currentChapter,
      verse: Number.parseInt(idMatch[2], 10) || currentVerse,
    }
  }
  const num = Number.parseInt((el.textContent ?? '').replace(/\D+/g, ''), 10)
  if (el.classList.contains('chapter-num')) {
    return { chapter: num || currentChapter, verse: 1 }
  }
  return { chapter: currentChapter, verse: num || currentVerse }
}

function getTargetNodeFromPoint(clientX: number, clientY: number, fallback: Node): Node {
  if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(clientX, clientY)
    if (range?.startContainer) return range.startContainer
  } else if (
    'caretPositionFromPoint' in document &&
    typeof (document as unknown as { caretPositionFromPoint: (x: number, y: number) => { offsetNode: Node } | null })
      .caretPositionFromPoint === 'function'
  ) {
    const pos = (
      document as unknown as { caretPositionFromPoint: (x: number, y: number) => { offsetNode: Node } | null }
    ).caretPositionFromPoint(clientX, clientY)
    if (pos?.offsetNode) return pos.offsetNode
  }
  return fallback
}

interface ParsedVerseSegment {
  chapter: number
  verse: number
  chunks: string[]
  nodes: Text[]
  matched: boolean
}

function collectVerseSegments(
  container: HTMLElement,
  canonical: string,
  matchTarget?: { targetNode: Node; rawTarget: Node } | null,
): { book: string; segments: ParsedVerseSegment[] } {
  const { book, chapter: initialChapter } = parseCanonicalBookAndChapter(canonical)
  const segments: ParsedVerseSegment[] = []
  let currentChapter = initialChapter
  let currentVerse = 1
  let currentSegment: ParsedVerseSegment | null = null

  const walk = (node: Node) => {
    if (node instanceof Element) {
      if (isIgnoredEsvNode(node)) return

      if (node.classList.contains('verse-num') || node.classList.contains('chapter-num')) {
        const parsed = parseMarkerIds(node, currentChapter, currentVerse)
        currentChapter = parsed.chapter
        currentVerse = parsed.verse
        currentSegment = {
          chapter: currentChapter,
          verse: currentVerse,
          chunks: [],
          nodes: [],
          matched: matchTarget
            ? node.contains(matchTarget.targetNode) || node === matchTarget.rawTarget
            : false,
        }
        segments.push(currentSegment)
        return
      }

      if ((node.tagName === 'P' || node.tagName === 'BR') && currentSegment && currentSegment.chunks.length > 0) {
        currentSegment.chunks.push(' ')
      }

      for (const child of node.childNodes) {
        walk(child)
      }
      return
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text
      const text = textNode.textContent ?? ''
      if (!currentSegment && text.trim()) {
        currentSegment = {
          chapter: currentChapter,
          verse: currentVerse,
          chunks: [],
          nodes: [],
          matched: false,
        }
        segments.push(currentSegment)
      }
      if (currentSegment) {
        if (text) {
          currentSegment.chunks.push(text)
          currentSegment.nodes.push(textNode)
        }
        if (matchTarget && (node === matchTarget.targetNode || node === matchTarget.rawTarget)) {
          currentSegment.matched = true
        }
      }
    }
  }

  walk(container)
  return { book, segments }
}

function formatVerseRangeReference(
  book: string,
  first: { chapter: number; verse: number },
  last: { chapter: number; verse: number },
): string {
  if (first.chapter === last.chapter && first.verse === last.verse) {
    return `${book} ${first.chapter}:${first.verse}`
  }
  if (first.chapter === last.chapter) {
    return `${book} ${first.chapter}:${first.verse}–${last.verse}`
  }
  return `${book} ${first.chapter}:${first.verse}–${last.chapter}:${last.verse}`
}

/**
 * Extracts the verse reference and clean text at the given viewport coordinates
 * inside a rendered `.esv-passage` container.
 */
export function extractVerseAtPoint(
  container: HTMLElement,
  canonical: string,
  clientX: number,
  clientY: number,
  eventTarget: EventTarget | null,
  options?: { ignoreSelection?: boolean },
): ExtractedVerse | null {
  if (!options?.ignoreSelection) {
    const selection = window.getSelection()?.toString().trim()
    if (selection) return null
  }

  const rawTarget = eventTarget instanceof Node ? eventTarget : null
  if (!rawTarget) return null

  const targetEl = rawTarget instanceof Element ? rawTarget : rawTarget.parentElement
  if (!targetEl || targetEl.closest('a, h2, h3, h4, p.copyright')) return null
  const parentP = targetEl.closest('p')
  if (parentP && isIgnoredEsvNode(parentP)) return null

  const targetNode = getTargetNodeFromPoint(clientX, clientY, rawTarget)
  const { book, segments } = collectVerseSegments(container, canonical, { targetNode, rawTarget })

  const hit = segments.find((s) => s.matched)
  if (!hit) return null

  const cleanText = hit.chunks.join('').replace(/\s+/g, ' ').trim()
  if (!cleanText) return null

  return {
    reference: formatVerseRangeReference(book, hit, hit),
    text: cleanText,
    nodes: hit.nodes,
    chapter: hit.chapter,
    verse: hit.verse,
  }
}

/**
 * Extracts a contiguous range of verses between `from` and `to` (inclusive)
 * inside a rendered `.esv-passage` container.
 */
export function extractVerseRange(
  container: HTMLElement,
  canonical: string,
  from: { chapter: number; verse: number },
  to: { chapter: number; verse: number },
): ExtractedVerse | null {
  const { book, segments } = collectVerseSegments(container, canonical)
  const fromIdx = segments.findIndex((s) => s.chapter === from.chapter && s.verse === from.verse)
  const toIdx = segments.findIndex((s) => s.chapter === to.chapter && s.verse === to.verse)
  if (fromIdx === -1 || toIdx === -1) return null

  const [lo, hi] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx]
  const slice = segments.slice(lo, hi + 1)
  if (slice.length === 0) return null

  const first = slice[0]
  const last = slice[slice.length - 1]
  const cleanText = slice
    .map((s) => s.chunks.join('').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
  if (!cleanText) return null

  return {
    reference: formatVerseRangeReference(book, first, last),
    text: cleanText,
    nodes: slice.flatMap((s) => s.nodes),
    chapter: first.chapter,
    verse: first.verse,
  }
}

/**
 * Temporarily wraps a verse's text nodes in `<mark class="esv-verse-highlight">`
 * and returns a cleanup function that restores the original DOM.
 */
export function highlightVerseNodes(nodes: Text[]): () => void {
  const marks: HTMLElement[] = []

  for (const textNode of nodes) {
    if (!textNode.isConnected || !textNode.textContent) continue
    const mark = document.createElement('mark')
    mark.className = 'esv-verse-highlight'
    textNode.parentNode?.insertBefore(mark, textNode)
    mark.appendChild(textNode)
    marks.push(mark)
  }

  return () => {
    for (const mark of marks) {
      const parent = mark.parentNode
      if (!parent) continue
      mark.replaceWith(...mark.childNodes)
      parent.normalize()
    }
  }
}

const HOVER_HIGHLIGHT_NAME = 'esv-verse-hover'

type HighlightRegistry = Map<string, unknown>
type HighlightCtor = new (...ranges: Range[]) => unknown

/**
 * Highlights a hovered verse using the CSS Custom Highlight API (no DOM mutation).
 * Pass `null` to clear the hover highlight.
 */
export function setHoveredVerseHighlight(nodes: Text[] | null): void {
  const cssObj = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: HighlightRegistry }) : null
  const HighlightClass = (globalThis as unknown as { Highlight?: HighlightCtor }).Highlight
  if (!cssObj?.highlights || !HighlightClass) return

  if (!nodes || nodes.length === 0) {
    cssObj.highlights.delete(HOVER_HIGHLIGHT_NAME)
    return
  }

  const ranges: Range[] = []
  for (const textNode of nodes) {
    if (!textNode.isConnected || !textNode.textContent) continue
    const range = document.createRange()
    range.selectNodeContents(textNode)
    ranges.push(range)
  }

  if (ranges.length === 0) {
    cssObj.highlights.delete(HOVER_HIGHLIGHT_NAME)
    return
  }

  cssObj.highlights.set(HOVER_HIGHLIGHT_NAME, new HighlightClass(...ranges))
}

export interface ExtractedVerse {
  reference: string
  text: string
  nodes: Text[]
  elements: HTMLElement[]
  book: string
  chapter: number
  verse: number
}

function getTargetNodeFromPoint(clientX: number, clientY: number, fallback: Node): Node {
  if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(clientX, clientY)
    if (range?.startContainer) return range.startContainer
  } else if (
    'caretPositionFromPoint' in document &&
    typeof (
      document as unknown as {
        caretPositionFromPoint: (x: number, y: number) => { offsetNode: Node } | null
      }
    ).caretPositionFromPoint === 'function'
  ) {
    const pos = (
      document as unknown as {
        caretPositionFromPoint: (x: number, y: number) => { offsetNode: Node } | null
      }
    ).caretPositionFromPoint(clientX, clientY)
    if (pos?.offsetNode) return pos.offsetNode
  }
  return fallback
}

interface ParsedVerseSegment {
  book: string
  chapter: number
  verse: number
  devoRef?: string
  chunks: string[]
  nodes: Text[]
  elements: HTMLElement[]
  matched: boolean
}

const SEGMENT_SELECTOR = '[data-book][data-chapter][data-verse], [data-devo-sentence]'

function collectTextNodes(node: Node, chunks: string[], nodes: Text[]): void {
  if (node instanceof Element) {
    if (node.classList.contains('verse-num') || node.classList.contains('chapter-num')) {
      return
    }
    for (const child of node.childNodes) {
      collectTextNodes(child, chunks, nodes)
    }
    return
  }

  if (node.nodeType === Node.TEXT_NODE) {
    const textNode = node as Text
    const text = textNode.textContent ?? ''
    if (text) {
      chunks.push(text)
      nodes.push(textNode)
    }
  }
}

function collectVerseSegments(
  container: HTMLElement,
  matchTarget?: { targetNode: Node; rawTarget: Node } | null,
): ParsedVerseSegment[] {
  const segments: ParsedVerseSegment[] = []
  const byKey = new Map<string, ParsedVerseSegment>()
  const verseEls = container.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR)

  for (const el of verseEls) {
    let book: string
    let chapter: number
    let verse: number
    let devoRef: string | undefined

    if (el.dataset.devoSentence !== undefined) {
      const sentenceIdx = Number.parseInt(el.dataset.devoSentence, 10)
      if (!Number.isFinite(sentenceIdx)) continue
      book = 'devo'
      chapter = 1
      verse = sentenceIdx
      devoRef = el.dataset.devoRef || 'Morning & Evening'
    } else {
      const parsedBook = el.dataset.book
      chapter = Number.parseInt(el.dataset.chapter ?? '', 10)
      verse = Number.parseInt(el.dataset.verse ?? '', 10)
      if (!parsedBook || !Number.isFinite(chapter) || !Number.isFinite(verse)) continue
      book = parsedBook
    }

    const key = `${book}|${chapter}|${verse}`
    let segment = byKey.get(key)
    if (!segment) {
      segment = {
        book,
        chapter,
        verse,
        devoRef,
        chunks: [],
        nodes: [],
        elements: [],
        matched: false,
      }
      byKey.set(key, segment)
      segments.push(segment)
    } else if (segment.chunks.length > 0) {
      segment.chunks.push(' ')
    }
    segment.elements.push(el)

    if (
      matchTarget &&
      (el.contains(matchTarget.targetNode) || el.contains(matchTarget.rawTarget))
    ) {
      segment.matched = true
    }

    collectTextNodes(el, segment.chunks, segment.nodes)
  }

  return segments
}

function formatVerseRangeReference(
  first: { book: string; chapter: number; verse: number; devoRef?: string },
  last: { book: string; chapter: number; verse: number; devoRef?: string },
): string {
  if (first.book === 'devo') {
    return first.devoRef || 'Morning & Evening'
  }
  if (first.book !== last.book) {
    return `${first.book} ${first.chapter}:${first.verse}–${last.book} ${last.chapter}:${last.verse}`
  }
  if (first.chapter === last.chapter && first.verse === last.verse) {
    return `${first.book} ${first.chapter}:${first.verse}`
  }
  if (first.chapter === last.chapter) {
    return `${first.book} ${first.chapter}:${first.verse}–${last.verse}`
  }
  return `${first.book} ${first.chapter}:${first.verse}–${last.chapter}:${last.verse}`
}

export function findVerseKeyAtPoint(
  container: HTMLElement,
  clientX: number,
  clientY: number,
  eventTarget: EventTarget | null,
): string | null {
  const rawTarget = eventTarget instanceof Node ? eventTarget : null
  if (!rawTarget) return null

  const targetEl = rawTarget instanceof Element ? rawTarget : rawTarget.parentElement
  if (!targetEl || targetEl.closest('a, h2, h3, h4, p.copyright, p.bible-subtitle')) return null

  const targetNode = getTargetNodeFromPoint(clientX, clientY, rawTarget)
  const hitElement =
    (targetNode instanceof Element ? targetNode : targetNode.parentElement)?.closest<HTMLElement>(
      SEGMENT_SELECTOR,
    ) ?? targetEl.closest<HTMLElement>(SEGMENT_SELECTOR)

  if (!hitElement || !container.contains(hitElement)) return null
  if (hitElement.dataset.devoSentence !== undefined) {
    return `devo|1|${hitElement.dataset.devoSentence}`
  }
  const { book, chapter, verse } = hitElement.dataset
  if (!book || !chapter || !verse) return null
  return `${book}|${chapter}|${verse}`
}

/**
 * Extracts the verse reference and clean text at the given viewport coordinates
 * inside a rendered `.bible-passage` container.
 */
export function extractVerseAtPoint(
  container: HTMLElement,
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
  if (!targetEl || targetEl.closest('a, h2, h3, h4, p.copyright, p.bible-subtitle')) return null

  const targetNode = getTargetNodeFromPoint(clientX, clientY, rawTarget)
  const segments = collectVerseSegments(container, { targetNode, rawTarget })

  const hit = segments.find((s) => s.matched)
  if (!hit) return null

  const cleanText = hit.chunks.join('').replace(/\s+/g, ' ').trim()
  if (!cleanText) return null

  return {
    reference: formatVerseRangeReference(hit, hit),
    text: cleanText,
    nodes: hit.nodes,
    elements: hit.elements,
    book: hit.book,
    chapter: hit.chapter,
    verse: hit.verse,
  }
}

/**
 * Extracts a contiguous range of verses between `from` and `to` (inclusive)
 * inside a rendered `.bible-passage` container.
 */
export function extractVerseRange(
  container: HTMLElement,
  from: { book: string; chapter: number; verse: number },
  to: { book: string; chapter: number; verse: number },
): ExtractedVerse | null {
  const segments = collectVerseSegments(container)
  const fromIdx = segments.findIndex(
    (s) => s.book === from.book && s.chapter === from.chapter && s.verse === from.verse,
  )
  const toIdx = segments.findIndex(
    (s) => s.book === to.book && s.chapter === to.chapter && s.verse === to.verse,
  )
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
    reference: formatVerseRangeReference(first, last),
    text: cleanText,
    nodes: slice.flatMap((s) => s.nodes),
    elements: slice.flatMap((s) => s.elements),
    book: first.book,
    chapter: first.chapter,
    verse: first.verse,
  }
}

/**
 * Applies `.bible-verse-selected` to a verse's `.bible-verse` elements without mutating text nodes,
 * and returns a cleanup function that removes the class.
 */
export function setSelectedVerseHighlight(elements: HTMLElement[]): () => void {
  for (const el of elements) {
    el.classList.add('bible-verse-selected')
  }

  return () => {
    for (const el of elements) {
      el.classList.remove('bible-verse-selected')
    }
  }
}

const HOVER_HIGHLIGHT_NAME = 'bible-verse-hover'

type HighlightRegistry = Map<string, unknown>
type HighlightCtor = new (...ranges: Range[]) => unknown

/**
 * Highlights a hovered verse using the CSS Custom Highlight API (no DOM mutation).
 * Pass `null` to clear the hover highlight.
 */
export function setHoveredVerseHighlight(nodes: Text[] | null): void {
  const cssObj =
    typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: HighlightRegistry }) : null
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

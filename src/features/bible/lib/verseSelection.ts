export interface ExtractedVerse {
  reference: string
  text: string
  nodes: Text[]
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
  chunks: string[]
  nodes: Text[]
  matched: boolean
}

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
  const verseEls = container.querySelectorAll<HTMLElement>('[data-book][data-chapter][data-verse]')

  for (const el of verseEls) {
    const book = el.dataset.book
    const chapter = Number.parseInt(el.dataset.chapter ?? '', 10)
    const verse = Number.parseInt(el.dataset.verse ?? '', 10)
    if (!book || !Number.isFinite(chapter) || !Number.isFinite(verse)) continue

    const key = `${book}|${chapter}|${verse}`
    let segment = byKey.get(key)
    if (!segment) {
      segment = {
        book,
        chapter,
        verse,
        chunks: [],
        nodes: [],
        matched: false,
      }
      byKey.set(key, segment)
      segments.push(segment)
    } else if (segment.chunks.length > 0) {
      segment.chunks.push(' ')
    }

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
  first: { book: string; chapter: number; verse: number },
  last: { book: string; chapter: number; verse: number },
): string {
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

/**
 * Extracts the verse reference and clean text at the given viewport coordinates
 * inside a rendered `.bible-passage` container.
 */
export function extractVerseAtPoint(
  container: HTMLElement,
  _canonical: string,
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
  _canonical: string,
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
    book: first.book,
    chapter: first.chapter,
    verse: first.verse,
  }
}

/**
 * Temporarily wraps a verse's text nodes in `<mark class="bible-verse-highlight">`
 * and returns a cleanup function that restores the original DOM.
 */
export function highlightVerseNodes(nodes: Text[]): () => void {
  const marks: HTMLElement[] = []

  for (const textNode of nodes) {
    if (!textNode.isConnected || !textNode.textContent) continue
    const mark = document.createElement('mark')
    mark.className = 'bible-verse-highlight'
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

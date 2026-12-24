export interface ExtractedVerseItem {
  bookId: string
  book: string
  chapter: number
  verse: number
}

export interface ExtractedVerseGroup {
  reference: string
  text: string
  bookId: string
  book: string
  chapter: number
  verse: number
}

export interface ExtractedVerse {
  reference: string
  text: string
  groups: ExtractedVerseGroup[]
  items: ExtractedVerseItem[]
  keys: string[]
  nodes: Text[]
  elements: HTMLElement[]
  bookId: string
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
  bookId: string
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
    if (
      node.classList.contains('verse-num') ||
      node.classList.contains('chapter-num') ||
      node.classList.contains('verse-bookmark-mark') ||
      node.classList.contains('footnote-marker')
    ) {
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
    let bookId: string
    let book: string
    let chapter: number
    let verse: number
    let devoRef: string | undefined

    if (el.dataset.devoSentence !== undefined) {
      const sentenceIdx = Number.parseInt(el.dataset.devoSentence, 10)
      if (!Number.isFinite(sentenceIdx)) continue
      bookId = 'DEVO'
      book = 'devo'
      chapter = 1
      verse = sentenceIdx
      devoRef = el.dataset.devoRef || 'Morning & Evening'
    } else {
      const parsedBook = el.dataset.book
      chapter = Number.parseInt(el.dataset.chapter ?? '', 10)
      verse = Number.parseInt(el.dataset.verse ?? '', 10)
      if (!parsedBook || !Number.isFinite(chapter) || !Number.isFinite(verse)) continue
      bookId = el.dataset.bookId ?? ''
      book = parsedBook
    }

    const key = `${book}|${chapter}|${verse}`
    let segment = byKey.get(key)
    if (!segment) {
      segment = {
        bookId,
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

function getSegmentKey(segment: { book: string; chapter: number; verse: number }): string {
  return `${segment.book}|${segment.chapter}|${segment.verse}`
}

function formatGroupedBibleReference(
  groups: Array<{ first: ParsedVerseSegment; last: ParsedVerseSegment }>,
): string {
  const parts: string[] = []
  let prevBook: string | null = null
  let prevChapter: number | null = null

  for (const { first, last } of groups) {
    const fullRef = formatVerseRangeReference(first, last)
    if (prevBook === first.book && prevChapter === first.chapter && first.book === last.book && first.chapter === last.chapter) {
      parts.push(first.verse === last.verse ? `${first.verse}` : `${first.verse}–${last.verse}`)
    } else {
      parts.push(fullRef)
    }
    prevBook = last.book
    prevChapter = last.chapter
  }

  return parts.join(', ')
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
  if (!targetEl || targetEl.closest('a, h2, h3, h4, p.copyright, p.bible-subtitle, .footnote-marker'))
    return null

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
  if (!targetEl || targetEl.closest('a, h2, h3, h4, p.copyright, p.bible-subtitle, .footnote-marker'))
    return null

  const targetNode = getTargetNodeFromPoint(clientX, clientY, rawTarget)
  const hitElement =
    (targetNode instanceof Element ? targetNode : targetNode.parentElement)?.closest<HTMLElement>(
      SEGMENT_SELECTOR,
    ) ?? targetEl.closest<HTMLElement>(SEGMENT_SELECTOR)
  const segments = collectVerseSegments(container, { targetNode, rawTarget })

  const hit =
    (hitElement ? segments.find((s) => s.elements.includes(hitElement)) : undefined) ??
    segments.find((s) => s.matched)
  if (!hit) return null

  const cleanText = hit.chunks.join('').replace(/\s+/g, ' ').trim()
  if (!cleanText) return null

  const reference = formatVerseRangeReference(hit, hit)
  const key = getSegmentKey(hit)

  return {
    reference,
    text: cleanText,
    groups: [
      {
        reference,
        text: cleanText,
        bookId: hit.bookId,
        book: hit.book,
        chapter: hit.chapter,
        verse: hit.verse,
      },
    ],
    items: [
      {
        bookId: hit.bookId,
        book: hit.book,
        chapter: hit.chapter,
        verse: hit.verse,
      },
    ],
    keys: [key],
    nodes: hit.nodes,
    elements: hit.elements,
    bookId: hit.bookId,
    book: hit.book,
    chapter: hit.chapter,
    verse: hit.verse,
  }
}

/**
 * Extracts and merges consecutive selected verses or devotional sentences into grouped blocks
 * in document order.
 */
export function extractSelectedSegments(
  container: HTMLElement,
  selectedKeys: ReadonlySet<string>,
): ExtractedVerse | null {
  if (selectedKeys.size === 0) return null

  const segments = collectVerseSegments(container)
  const selectedIndices: number[] = []
  for (let i = 0; i < segments.length; i++) {
    if (selectedKeys.has(getSegmentKey(segments[i]))) {
      selectedIndices.push(i)
    }
  }
  if (selectedIndices.length === 0) return null

  const runs: Array<{ firstIdx: number; lastIdx: number; slice: ParsedVerseSegment[] }> = []
  for (const idx of selectedIndices) {
    const seg = segments[idx]
    const prevRun = runs[runs.length - 1]
    const prevSeg = prevRun ? segments[prevRun.lastIdx] : null
    const isConsecutive =
      prevRun !== undefined &&
      prevSeg !== null &&
      idx === prevRun.lastIdx + 1 &&
      (seg.book === 'devo' || (seg.book === prevSeg.book && seg.chapter === prevSeg.chapter))

    if (isConsecutive) {
      prevRun.lastIdx = idx
      prevRun.slice.push(seg)
    } else {
      runs.push({ firstIdx: idx, lastIdx: idx, slice: [seg] })
    }
  }

  const groups: ExtractedVerseGroup[] = []
  const items: ExtractedVerseItem[] = []
  const referencePairs: Array<{ first: ParsedVerseSegment; last: ParsedVerseSegment }> = []
  const allNodes: Text[] = []
  const allElements: HTMLElement[] = []
  const allKeys: string[] = []

  for (const run of runs) {
    const first = run.slice[0]
    const last = run.slice[run.slice.length - 1]
    const groupText = run.slice
      .map((s) => s.chunks.join('').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' ')
    if (!groupText) continue

    groups.push({
      reference: formatVerseRangeReference(first, last),
      text: groupText,
      bookId: first.bookId,
      book: first.book,
      chapter: first.chapter,
      verse: first.verse,
    })
    referencePairs.push({ first, last })
    for (const seg of run.slice) {
      items.push({
        bookId: seg.bookId,
        book: seg.book,
        chapter: seg.chapter,
        verse: seg.verse,
      })
      allNodes.push(...seg.nodes)
      allElements.push(...seg.elements)
      allKeys.push(getSegmentKey(seg))
    }
  }

  if (groups.length === 0) return null

  const firstGroup = groups[0]
  const reference =
    firstGroup.book === 'devo'
      ? firstGroup.reference
      : formatGroupedBibleReference(referencePairs)

  return {
    reference,
    text: groups.map((g) => g.text).join('\n\n'),
    groups,
    items,
    keys: allKeys,
    nodes: allNodes,
    elements: allElements,
    bookId: firstGroup.bookId,
    book: firstGroup.book,
    chapter: firstGroup.chapter,
    verse: firstGroup.verse,
  }
}

/**
 * Returns all segment keys between `anchorKey` and `targetKey` (inclusive) in document order.
 */
export function collectSegmentKeysBetween(
  container: HTMLElement,
  anchorKey: string,
  targetKey: string,
): string[] {
  const segments = collectVerseSegments(container)
  const anchorIdx = segments.findIndex((s) => getSegmentKey(s) === anchorKey)
  const targetIdx = segments.findIndex((s) => getSegmentKey(s) === targetKey)
  if (anchorIdx === -1 || targetIdx === -1) return []
  const [lo, hi] = anchorIdx <= targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx]
  return segments.slice(lo, hi + 1).map(getSegmentKey)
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

  const firstRef = formatVerseRangeReference(first, last)
  return {
    reference: firstRef,
    text: cleanText,
    groups: [
      {
        reference: firstRef,
        text: cleanText,
        bookId: first.bookId,
        book: first.book,
        chapter: first.chapter,
        verse: first.verse,
      },
    ],
    items: slice.map((s) => ({
      bookId: s.bookId,
      book: s.book,
      chapter: s.chapter,
      verse: s.verse,
    })),
    keys: slice.map(getSegmentKey),
    nodes: slice.flatMap((s) => s.nodes),
    elements: slice.flatMap((s) => s.elements),
    bookId: first.bookId,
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

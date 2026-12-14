import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  extractVerseAtPoint,
  extractVerseRange,
  highlightVerseNodes,
  setHoveredVerseHighlight,
  type ExtractedVerse,
} from '@/features/bible/lib/verseSelection'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

interface UseVerseSelectionOptions {
  passageRef: string | undefined
  canonical: string | undefined
  onAddQuote: (quote: string) => Promise<void>
}

interface MenuState {
  passageRef: string
  verse: ExtractedVerse
  x: number
  y: number
}

interface AnchorState {
  passageRef: string
  verse: ExtractedVerse
}

export function useVerseSelection({
  passageRef,
  canonical,
  onAddQuote,
}: UseVerseSelectionOptions) {
  const passageContainerRef = useRef<HTMLDivElement | null>(null)
  const verseMenuRef = useRef<HTMLDivElement | null>(null)
  const hoveredRef = useRef<string | null>(null)

  const [menuState, setMenuState] = useState<MenuState | null>(null)
  const [anchorState, setAnchorState] = useState<AnchorState | null>(null)
  const [savingQuote, setSavingQuote] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null)

  const verseMenu = passageRef && menuState?.passageRef === passageRef ? menuState : null
  const rangeAnchor =
    passageRef && anchorState?.passageRef === passageRef ? anchorState.verse : null

  useEffect(() => {
    hoveredRef.current = null
    setHoveredVerseHighlight(null)
  }, [passageRef])

  useLayoutEffect(() => {
    const highlightedVerse = verseMenu?.verse ?? rangeAnchor
    if (!highlightedVerse) return

    hoveredRef.current = null
    setHoveredVerseHighlight(null)
    const removeHighlight = highlightVerseNodes(highlightedVerse.nodes)

    if (verseMenu && verseMenuRef.current) {
      const menuEl = verseMenuRef.current
      const menuRect = menuEl.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const bottomReserved = window.innerWidth < 640 ? 72 : margin

      const marks = passageContainerRef.current?.querySelectorAll('mark.bible-verse-highlight')
      let anchorTop = verseMenu.y - 12
      let anchorBottom = verseMenu.y + 12

      if (marks && marks.length > 0) {
        anchorTop = Infinity
        anchorBottom = -Infinity
        for (const mark of marks) {
          const r = mark.getBoundingClientRect()
          if (r.width === 0 && r.height === 0) continue
          anchorTop = Math.min(anchorTop, r.top)
          anchorBottom = Math.max(anchorBottom, r.bottom)
        }
        if (!Number.isFinite(anchorTop)) {
          anchorTop = verseMenu.y - 12
          anchorBottom = verseMenu.y + 12
        }
      }

      const fitsBelow = anchorBottom + gap + menuRect.height <= window.innerHeight - bottomReserved
      const top = fitsBelow
        ? anchorBottom + gap
        : Math.max(margin, anchorTop - gap - menuRect.height)

      const left = Math.min(
        Math.max(margin, verseMenu.x - menuRect.width / 2),
        window.innerWidth - menuRect.width - margin,
      )

      menuEl.style.left = `${left}px`
      menuEl.style.top = `${top}px`
      menuEl.style.visibility = 'visible'
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuState(null)
        setAnchorState(null)
      }
    }
    const onScroll = () => {
      if (verseMenu) setMenuState(null)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      removeHighlight()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll)
    }
  }, [verseMenu, rangeAnchor])

  useEffect(() => {
    if (!addedFeedback) return
    const timer = window.setTimeout(() => setAddedFeedback(null), 2500)
    return () => window.clearTimeout(timer)
  }, [addedFeedback])

  const clearHoverHighlight = () => {
    if (hoveredRef.current !== null) {
      hoveredRef.current = null
      setHoveredVerseHighlight(null)
    }
  }

  const handlePassageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (verseMenu || !passageContainerRef.current || !canonical) {
      clearHoverHighlight()
      return
    }
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return

    const extracted = extractVerseAtPoint(
      passageContainerRef.current,
      canonical,
      e.clientX,
      e.clientY,
      e.target,
      { ignoreSelection: true },
    )
    if (!extracted) {
      clearHoverHighlight()
      return
    }
    if (hoveredRef.current !== extracted.reference) {
      hoveredRef.current = extracted.reference
      if (rangeAnchor) {
        const range = extractVerseRange(
          passageContainerRef.current,
          canonical,
          rangeAnchor,
          extracted,
        )
        setHoveredVerseHighlight(range ? range.nodes : extracted.nodes)
      } else {
        setHoveredVerseHighlight(extracted.nodes)
      }
    }
  }

  const handlePassageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!passageContainerRef.current || !canonical || !passageRef) return
    const extracted = extractVerseAtPoint(
      passageContainerRef.current,
      canonical,
      e.clientX,
      e.clientY,
      e.target,
    )
    if (!extracted) return
    hapticTap()

    if (rangeAnchor) {
      const range =
        extractVerseRange(
          passageContainerRef.current,
          canonical,
          rangeAnchor,
          extracted,
        ) ?? extracted
      setAnchorState(null)
      setMenuState({ passageRef, verse: range, x: e.clientX, y: e.clientY })
      return
    }

    setMenuState({ passageRef, verse: extracted, x: e.clientX, y: e.clientY })
  }

  const startRangeSelection = () => {
    if (!verseMenu || !passageRef) return
    hapticTap()
    setAnchorState({ passageRef, verse: verseMenu.verse })
    setMenuState(null)
  }

  const addSelectedVerseToReflection = async () => {
    if (!verseMenu || savingQuote) return
    setSavingQuote(true)
    try {
      const quote = `> ${verseMenu.verse.text}\n> — **${verseMenu.verse.reference}** (BSB)`
      await onAddQuote(quote)
      hapticSuccess()
      setAddedFeedback(verseMenu.verse.reference)
      setMenuState(null)
    } finally {
      setSavingQuote(false)
    }
  }

  return {
    passageContainerRef,
    verseMenuRef,
    verseMenu,
    rangeAnchor,
    savingQuote,
    addedFeedback,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    startRangeSelection,
    addSelectedVerseToReflection,
    dismissVerseMenu: () => setMenuState(null),
    cancelRangeSelection: () => setAnchorState(null),
  }
}

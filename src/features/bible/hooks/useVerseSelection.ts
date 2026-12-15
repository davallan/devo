import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  extractVerseAtPoint,
  extractVerseRange,
  findVerseKeyAtPoint,
  setHoveredVerseHighlight,
  setSelectedVerseHighlight,
  type ExtractedVerse,
} from '@/features/bible/lib/verseSelection'
import { hapticSuccess, hapticTap } from '@/lib/haptics'

interface UseVerseSelectionOptions {
  passageRef: string | undefined
  onAddQuote: (quote: string) => Promise<void>
}

interface SelectionState {
  passageRef: string
  anchor: ExtractedVerse
  current: ExtractedVerse
}

export function useVerseSelection({
  passageRef,
  onAddQuote,
}: UseVerseSelectionOptions) {
  const passageContainerRef = useRef<HTMLDivElement | null>(null)
  const hoveredRef = useRef<string | null>(null)

  const [selectionState, setSelectionState] = useState<SelectionState | null>(null)
  const [savingQuote, setSavingQuote] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const activeSelection =
    passageRef &&
    selectionState?.passageRef === passageRef &&
    selectionState.current.elements.length > 0 &&
    selectionState.current.elements.every((el) => el.isConnected)
      ? selectionState
      : null
  const selectedVerse = activeSelection?.current ?? null

  useEffect(() => {
    hoveredRef.current = null
    setHoveredVerseHighlight(null)
    return () => {
      hoveredRef.current = null
      setHoveredVerseHighlight(null)
    }
  }, [passageRef])

  useLayoutEffect(() => {
    if (!selectedVerse) return

    hoveredRef.current = null
    setHoveredVerseHighlight(null)
    const removeHighlight = setSelectedVerseHighlight(selectedVerse.elements)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectionState(null)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      removeHighlight()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [selectedVerse])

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
    const container = passageContainerRef.current
    if (!container || !passageRef) {
      clearHoverHighlight()
      return
    }
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return

    const fastKey = findVerseKeyAtPoint(container, e.clientX, e.clientY, e.target)
    if (!fastKey) {
      clearHoverHighlight()
      return
    }
    if (hoveredRef.current === fastKey) return

    const extracted = extractVerseAtPoint(container, e.clientX, e.clientY, e.target, {
      ignoreSelection: true,
    })
    if (!extracted) {
      clearHoverHighlight()
      return
    }

    hoveredRef.current = fastKey
    if (activeSelection) {
      const range = extractVerseRange(container, activeSelection.anchor, extracted)
      setHoveredVerseHighlight(range ? range.nodes : extracted.nodes)
    } else {
      setHoveredVerseHighlight(extracted.nodes)
    }
  }

  const handlePassageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = passageContainerRef.current
    if (!container || !passageRef) return
    const extracted = extractVerseAtPoint(container, e.clientX, e.clientY, e.target)
    if (!extracted) return
    hapticTap()
    setAddedFeedback(null)
    setSaveError(null)

    if (!activeSelection) {
      setSelectionState({ passageRef, anchor: extracted, current: extracted })
      return
    }

    const isSingleSelection =
      activeSelection.current.elements.length === activeSelection.anchor.elements.length &&
      activeSelection.current.elements[0] === activeSelection.anchor.elements[0]
    if (isSingleSelection && extracted.elements[0] === activeSelection.anchor.elements[0]) {
      setSelectionState(null)
      return
    }

    const range =
      extractVerseRange(container, activeSelection.anchor, extracted) ?? extracted
    setSelectionState({ passageRef, anchor: activeSelection.anchor, current: range })
  }

  const addSelectedVerseToReflection = async () => {
    if (!selectedVerse || savingQuote) return
    setSaveError(null)
    setSavingQuote(true)
    const isDevo = selectedVerse.book === 'devo'
    try {
      const attribution = isDevo ? selectedVerse.reference : `${selectedVerse.reference} (BSB)`
      const quote = `> ${selectedVerse.text}\n> — **${attribution}**`
      await onAddQuote(quote)
      hapticSuccess()
      setAddedFeedback(selectedVerse.reference)
      setSelectionState(null)
    } catch {
      setSaveError(
        isDevo
          ? 'Could not save selection to reflection. Please try again.'
          : 'Could not save verse to reflection. Please try again.',
      )
    } finally {
      setSavingQuote(false)
    }
  }

  return {
    passageContainerRef,
    selectedVerse,
    savingQuote,
    addedFeedback,
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    addSelectedVerseToReflection,
    clearSelection: () => {
      setSaveError(null)
      setSelectionState(null)
    },
  }
}

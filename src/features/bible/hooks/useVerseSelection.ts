import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  extractSelectedSegments,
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
  onAddQuote?: (quote: string) => Promise<void>
  onAddToMarginNote?: (quote: string) => Promise<void>
  onCreatePrayer?: (payload: { quote: string; reference: string }) => Promise<void> | void
  onSelectionDismissed?: () => void
}

function formatSelectionQuote(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    return `${selectedVerse.groups.map((g) => `> ${g.text}`).join('\n>\n')}\n> — **${selectedVerse.reference}**`
  }
  return selectedVerse.groups
    .map((g) => `> ${g.text}\n> — **${g.reference} (BSB)**`)
    .join('\n\n')
}

interface SelectionState {
  passageRef: string
  keys: string[]
  current: ExtractedVerse
}

export function useVerseSelection({
  passageRef,
  onAddQuote,
  onAddToMarginNote,
  onCreatePrayer,
  onSelectionDismissed,
}: UseVerseSelectionOptions) {
  const passageContainerRef = useRef<HTMLDivElement | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const onSelectionDismissedRef = useRef(onSelectionDismissed)
  useEffect(() => {
    onSelectionDismissedRef.current = onSelectionDismissed
  }, [onSelectionDismissed])

  const [selectionState, setSelectionState] = useState<SelectionState | null>(null)
  const [savingQuote, setSavingQuote] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [prevPassageRef, setPrevPassageRef] = useState(passageRef)

  if (prevPassageRef !== passageRef) {
    setPrevPassageRef(passageRef)
    setSelectionState(null)
    setSaveError(null)
  }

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
        onSelectionDismissedRef.current?.()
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
    setHoveredVerseHighlight(extracted.nodes)
  }

  const handlePassageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = passageContainerRef.current
    if (!container || !passageRef || savingQuote) return
    const extracted = extractVerseAtPoint(container, e.clientX, e.clientY, e.target)
    if (!extracted) return
    hapticTap()
    setAddedFeedback(null)
    setSaveError(null)

    const clickedKey = extracted.keys[0]
    if (!clickedKey) return

    if (!activeSelection) {
      setSelectionState({ passageRef, keys: [clickedKey], current: extracted })
      return
    }

    const nextKeys = new Set(activeSelection.keys)
    if (nextKeys.has(clickedKey)) {
      nextKeys.delete(clickedKey)
    } else {
      nextKeys.add(clickedKey)
    }

    if (nextKeys.size === 0) {
      setSelectionState(null)
      onSelectionDismissedRef.current?.()
      return
    }

    const merged = extractSelectedSegments(container, nextKeys)
    if (!merged) {
      setSelectionState(null)
      return
    }
    setSelectionState({ passageRef, keys: merged.keys, current: merged })
  }

  const saveQuoteTo = async (
    handler: ((quote: string) => Promise<void>) | undefined,
    destinationLabel: string,
    errorFallback: string,
  ) => {
    if (!selectedVerse || !handler || savingQuote) return
    setSaveError(null)
    setSavingQuote(true)
    try {
      const quote = formatSelectionQuote(selectedVerse)
      await handler(quote)
      hapticSuccess()
      setAddedFeedback(`${selectedVerse.reference} ${destinationLabel}`)
      setSelectionState(null)
    } catch {
      setSaveError(errorFallback)
    } finally {
      setSavingQuote(false)
    }
  }

  const addSelectedVerseToReflection = () =>
    saveQuoteTo(
      onAddQuote,
      'to reflection',
      selectedVerse?.book === 'devo'
        ? 'Could not save selection to reflection. Please try again.'
        : 'Could not save verse to reflection. Please try again.',
    )

  const addSelectedVerseToMarginNote = () =>
    saveQuoteTo(
      onAddToMarginNote,
      'to margin notes',
      'Could not save verse to margin notes. Please try again.',
    )

  const createPrayerFromSelectedVerse = async () => {
    if (!selectedVerse || !onCreatePrayer || savingQuote) return
    hapticTap()
    const quote = formatSelectionQuote(selectedVerse)
    const reference = selectedVerse.reference
    setSelectionState(null)
    await onCreatePrayer({ quote, reference })
  }

  const selectVerseRange = useCallback(
    (
      targetBook: string,
      targetChapter: number,
      fromVerse: number,
      toVerse?: number,
      options?: { silent?: boolean },
    ): boolean => {
      const container = passageContainerRef.current
      if (!container || !passageRef || savingQuote) return false
      const endVerse = toVerse !== undefined && toVerse >= fromVerse ? toVerse : fromVerse
      const extracted =
        extractVerseRange(
          container,
          { book: targetBook, chapter: targetChapter, verse: fromVerse },
          { book: targetBook, chapter: targetChapter, verse: endVerse },
        ) ??
        extractVerseRange(
          container,
          { book: targetBook, chapter: targetChapter, verse: fromVerse },
          { book: targetBook, chapter: targetChapter, verse: fromVerse },
        )
      if (!extracted) return false
      if (!options?.silent) {
        hapticTap()
      }
      setAddedFeedback(null)
      setSaveError(null)
      setSelectionState({ passageRef, keys: extracted.keys, current: extracted })
      window.requestAnimationFrame(() => {
        extracted.elements[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
      return true
    },
    [passageRef, savingQuote],
  )

  return {
    passageContainerRef,
    selectedVerse,
    savingQuote,
    addedFeedback,
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    selectVerseRange,
    addSelectedVerseToReflection,
    addSelectedVerseToMarginNote,
    createPrayerFromSelectedVerse,
    clearSelection: () => {
      setSaveError(null)
      setSelectionState(null)
    },
  }
}

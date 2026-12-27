import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useToast } from '@/contexts/toast-context'
import {
  collectSegmentKeysBetween,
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

function formatSelectionShareText(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    const body = selectedVerse.groups.map((g) => g.text).join('\n\n')
    return `“${body}”\n— ${selectedVerse.reference}`
  }
  return selectedVerse.groups
    .map((g) => `“${g.text}”\n— ${g.reference} (BSB)`)
    .join('\n\n')
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatSelectionHtmlQuote(selectedVerse: ExtractedVerse): string {
  if (selectedVerse.book === 'devo') {
    const paragraphs = selectedVerse.groups
      .map((g) => `<p>${escapeHtml(g.text)}</p>`)
      .join('')
    return `<blockquote>${paragraphs}<p>— <strong>${escapeHtml(selectedVerse.reference)}</strong></p></blockquote>`
  }
  return selectedVerse.groups
    .map(
      (g) =>
        `<blockquote><p>${escapeHtml(g.text)}<br />— <strong>${escapeHtml(g.reference)} (BSB)</strong></p></blockquote>`,
    )
    .join('')
}

async function copyFormattedQuoteToClipboard(plainMarkdown: string, html: string): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([plainMarkdown], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      return
    } catch {
      // Fall back to plain-text clipboard write when rich ClipboardItem is blocked or unsupported
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plainMarkdown)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = plainMarkdown
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)
  if (!ok) {
    throw new Error('Copy command failed')
  }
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
  const { showToast } = useToast()
  const passageContainerRef = useRef<HTMLDivElement | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const lastAnchorKeyRef = useRef<string | null>(null)
  const onSelectionDismissedRef = useRef(onSelectionDismissed)
  useEffect(() => {
    onSelectionDismissedRef.current = onSelectionDismissed
  }, [onSelectionDismissed])

  const [selectionState, setSelectionState] = useState<SelectionState | null>(null)
  const [savingQuote, setSavingQuote] = useState(false)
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
    lastAnchorKeyRef.current = null
    setHoveredVerseHighlight(null)
    return () => {
      hoveredRef.current = null
      lastAnchorKeyRef.current = null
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
    const isShiftRange = e.shiftKey && Boolean(activeSelection)
    const extracted = extractVerseAtPoint(container, e.clientX, e.clientY, e.target, {
      ignoreSelection: isShiftRange,
    })
    if (!extracted) return
    if (isShiftRange) {
      window.getSelection()?.removeAllRanges()
    }
    hapticTap()
    setSaveError(null)

    const clickedKey = extracted.keys[0]
    if (!clickedKey) return

    if (!activeSelection) {
      lastAnchorKeyRef.current = clickedKey
      setSelectionState({ passageRef, keys: [clickedKey], current: extracted })
      return
    }

    if (isShiftRange) {
      const anchorKey =
        lastAnchorKeyRef.current ?? activeSelection.keys[activeSelection.keys.length - 1]
      const rangeKeys = anchorKey
        ? collectSegmentKeysBetween(container, anchorKey, clickedKey)
        : []
      if (rangeKeys.length > 0) {
        const nextKeys = new Set(activeSelection.keys)
        for (const k of rangeKeys) {
          nextKeys.add(k)
        }
        const merged = extractSelectedSegments(container, nextKeys)
        if (merged) {
          setSelectionState({ passageRef, keys: merged.keys, current: merged })
          return
        }
      }
    }

    lastAnchorKeyRef.current = clickedKey
    const nextKeys = new Set(activeSelection.keys)
    if (nextKeys.has(clickedKey)) {
      nextKeys.delete(clickedKey)
    } else {
      nextKeys.add(clickedKey)
    }

    if (nextKeys.size === 0) {
      lastAnchorKeyRef.current = null
      setSelectionState(null)
      onSelectionDismissedRef.current?.()
      return
    }

    const merged = extractSelectedSegments(container, nextKeys)
    if (!merged) {
      lastAnchorKeyRef.current = null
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
      showToast({ message: `Added ${selectedVerse.reference} ${destinationLabel}` })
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

  const copySelectedVerse = async () => {
    if (!selectedVerse || savingQuote) return
    setSaveError(null)
    try {
      const plain = formatSelectionQuote(selectedVerse)
      const html = formatSelectionHtmlQuote(selectedVerse)
      await copyFormattedQuoteToClipboard(plain, html)
      hapticSuccess()
      showToast({ message: `Copied ${selectedVerse.reference}` })
      setSelectionState(null)
      onSelectionDismissedRef.current?.()
    } catch {
      setSaveError('Could not copy selection. Please try again.')
    }
  }

  const shareSelectedVerse = async () => {
    if (!selectedVerse || savingQuote) return
    setSaveError(null)
    const shareText = formatSelectionShareText(selectedVerse)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        hapticTap()
        await navigator.share({
          title: selectedVerse.reference,
          text: shareText,
        })
        setSelectionState(null)
        onSelectionDismissedRef.current?.()
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        // Fall through to clipboard copy if Web Share fails
      }
    }
    try {
      const plain = formatSelectionQuote(selectedVerse)
      const html = formatSelectionHtmlQuote(selectedVerse)
      await copyFormattedQuoteToClipboard(plain, html)
      hapticSuccess()
      showToast({ message: `Copied ${selectedVerse.reference} to share` })
      setSelectionState(null)
      onSelectionDismissedRef.current?.()
    } catch {
      setSaveError('Could not share selection. Please try again.')
    }
  }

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
      setSaveError(null)
      lastAnchorKeyRef.current = extracted.keys[0] ?? null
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
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    selectVerseRange,
    addSelectedVerseToReflection,
    addSelectedVerseToMarginNote,
    copySelectedVerse,
    shareSelectedVerse,
    createPrayerFromSelectedVerse,
    clearSelection: () => {
      setSaveError(null)
      lastAnchorKeyRef.current = null
      setSelectionState(null)
    },
  }
}

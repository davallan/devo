import { useCallback, useEffect, useRef, useState } from 'react'
import { hapticTap } from '@/lib/haptics'

const HIGHLIGHT_DURATION_MS = 2200

/**
 * Tracks a temporarily highlighted footnote ID when a user taps an inline
 * footnote marker inside a selected verse.
 */
export function useHighlightedFootnote(active: boolean) {
  const [highlightedFootnoteId, setHighlightedFootnoteId] = useState<number | null>(null)
  const timerRef = useRef<number | null>(null)
  const [prevActive, setPrevActive] = useState(active)

  if (prevActive !== active) {
    setPrevActive(active)
    if (!active) {
      setHighlightedFootnoteId(null)
    }
  }

  useEffect(() => {
    if (!active && timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [active])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const highlightFootnote = useCallback((noteId: number) => {
    hapticTap()
    setHighlightedFootnoteId(noteId)
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setHighlightedFootnoteId(null)
    }, HIGHLIGHT_DURATION_MS)
  }, [])

  return { highlightedFootnoteId, highlightFootnote }
}

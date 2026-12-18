import { useCallback, useEffect, useRef, useState } from 'react'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { findFootnoteLocation } from '@/features/bible/lib/footnoteRefs'
import type { ExtractedVerse } from '@/features/bible/lib/verseSelection'
import { hapticTap } from '@/lib/haptics'

const HIGHLIGHT_DURATION_MS = 2200

interface UseHighlightedFootnoteOptions {
  passageData: BsbPassageResult | null
  selectedVerse: ExtractedVerse | null
  selectVerseRange: (
    targetBook: string,
    targetChapter: number,
    fromVerse: number,
    toVerse?: number,
  ) => boolean
}

/**
 * Tracks a temporarily highlighted footnote ID and selects its verse when a
 * user taps an inline footnote marker in the passage.
 */
export function useHighlightedFootnote({
  passageData,
  selectedVerse,
  selectVerseRange,
}: UseHighlightedFootnoteOptions) {
  const active = Boolean(selectedVerse)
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

  const highlightFootnote = useCallback(
    (noteId: number) => {
      if (passageData) {
        const loc = findFootnoteLocation(passageData.chapters, noteId)
        if (loc) {
          const targetKey = `${loc.bookName}|${loc.chapter}|${loc.verse}`
          if (!selectedVerse?.keys.includes(targetKey)) {
            selectVerseRange(loc.bookName, loc.chapter, loc.verse)
          }
        }
      }

      hapticTap()
      setHighlightedFootnoteId(noteId)
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setHighlightedFootnoteId(null)
      }, HIGHLIGHT_DURATION_MS)
    },
    [passageData, selectedVerse, selectVerseRange],
  )

  return { highlightedFootnoteId, highlightFootnote }
}

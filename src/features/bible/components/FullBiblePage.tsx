import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Feather,
  GitBranch,
  Headphones,
  Pause,
} from 'lucide-react'
import {
  CardFooterActions,
  type CardFooterActionItem,
} from '@/components/shared/CardFooterActions'
import { Button } from '@/components/ui/button'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { useAuth } from '@/contexts/auth-context'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import { ChapterContextPanel } from '@/features/bible/components/ChapterContextPanel'
import {
  MarginNotesPanel,
  type MarginNotesEditorHandle,
} from '@/features/bible/components/MarginNotesPanel'
import {
  MobileMarginNotesDrawer,
  type StudyPanelTab,
} from '@/features/bible/components/MobileMarginNotesDrawer'
import { PassageCard } from '@/features/bible/components/PassageCard'
import { ReadingWatermark } from '@/features/bible/components/ReadingWatermark'
import {
  VerseContextMenu,
  type VerseBookmarkControl,
  type VerseHighlightControl,
} from '@/features/bible/components/VerseContextMenu'
import {
  BIBLE_BOOKS,
  type BibleBook,
  clampChapter,
  getAdjacentChapter,
  getBibleBook,
} from '@/features/bible/data/bibleBooks'
import {
  bibleChapterQueryKey,
  prefetchAdjacentChapters,
  useBibleChapterQuery,
} from '@/features/bible/hooks/useBibleChapter'
import { useBibleGraph, useTheographicChapter } from '@/features/bible/hooks/useBibleGraph'
import { useRecordBibleVisit } from '@/features/bible/hooks/useBibleHistory'
import { useBookmarks } from '@/features/bible/hooks/useBookmarks'
import { useHighlights } from '@/features/bible/hooks/useHighlights'
import { useHighlightedFootnote } from '@/features/bible/hooks/useHighlightedFootnote'
import { useMarginNotes } from '@/features/bible/hooks/useMarginNotes'
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import {
  makeBibleHighlightKey,
  resolveBibleSelectionHighlightSummary,
} from '@/features/bible/lib/highlights'
import {
  type BiblePassageSnapshot,
  readBiblePassageSnapshot,
  writeBiblePassageSnapshot,
} from '@/features/bible/lib/readingPositionMemory'
import { getEntitiesForVerses } from '@/features/bible/lib/theographicApi'
import { saveVerseImageDraft } from '@/features/bible/lib/verseImageConfig'
import { saveNewPrayerDraft } from '@/features/prayers/lib/prayerDraft'
import { useIdleWakeLock } from '@/hooks/useWakeLock'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import { markWelcomeSeen } from '@/lib/welcomeVisit'

const MARGIN_NOTES_OPEN_KEY = 'devo:margin_notes_open'
const STUDY_PANEL_TAB_KEY = 'devo:study_panel_tab'
const MOBILE_DRAWER_QUERY = '(max-width: 767px)'
const VISIT_RECORD_DELAY_MS = 10_000

const DESKTOP_STUDY_TABS: ReadonlyArray<SegmentedControlOption<StudyPanelTab>> = [
  { value: 'notes', label: 'Notes', icon: Feather },
  { value: 'context', label: 'Context', icon: GitBranch },
]

function useIsMobileDrawer(): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_DRAWER_QUERY).matches : false,
  )

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_DRAWER_QUERY)
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return matches
}

function loadDesktopNotesOpen(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MARGIN_NOTES_OPEN_KEY) === 'true'
  } catch {
    return false
  }
}

function loadDesktopStudyTab(): StudyPanelTab {
  if (typeof window === 'undefined') return 'notes'
  try {
    return window.localStorage.getItem(STUDY_PANEL_TAB_KEY) === 'context' ? 'context' : 'notes'
  } catch {
    return 'notes'
  }
}

function saveDesktopStudyTab(tab: StudyPanelTab): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STUDY_PANEL_TAB_KEY, tab)
  } catch {
    // Ignore storage quota errors
  }
}

export function FullBiblePage() {
  const search = useSearch({ from: '/bible/' })
  const navigate = useNavigate()
  const historyKey = useLocation({
    select: (loc) => {
      const state = loc.state as { __TSR_key?: string; key?: string } | undefined
      return state?.__TSR_key ?? state?.key ?? loc.href
    },
  })
  const queryClient = useQueryClient()
  const { isPublicMode } = useAuth()
  const { readingSettings, biblePosition, setBiblePosition } = usePreferences()
  const { showToast } = useToast()
  useIdleWakeLock(true)

  // Snapshot stored for this exact router history entry (present when returning via Back/Forward)
  const [snapshotState, setSnapshotState] = useState<{
    key: string
    snapshot: BiblePassageSnapshot | null
  }>(() => ({
    key: historyKey,
    snapshot: readBiblePassageSnapshot(historyKey),
  }))
  if (snapshotState.key !== historyKey) {
    setSnapshotState({
      key: historyKey,
      snapshot: readBiblePassageSnapshot(historyKey),
    })
  }
  const restoredSnapshot = snapshotState.snapshot

  useEffect(() => {
    if (isPublicMode) {
      markWelcomeSeen()
    }
  }, [isPublicMode])
  const {
    isOpen: isAudioOpen,
    passageKey: audioPassageKey,
    isPlaying: isAudioPlaying,
    startPassage,
    togglePlayPause,
    requestAutoplayForPassage,
  } = usePassageAudio()

  const searchBook = getBibleBook(search.book)
  const restoredBook = !searchBook && restoredSnapshot ? getBibleBook(restoredSnapshot.bookId) : undefined
  const book = searchBook ?? restoredBook ?? getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const chapter = clampChapter(
    book,
    searchBook
      ? search.chapter
      : restoredBook && restoredSnapshot
        ? restoredSnapshot.chapter
        : biblePosition.chapter,
  )
  const marginPassageKey = `${book.bookId}:${chapter}`
  const currentAudioKey = `bible:${book.bookId}:${chapter}`

  const restoredForKeyRef = useRef<string | null>(null)
  const shouldRestoreSavedScroll = Boolean(
    restoredSnapshot &&
      restoredSnapshot.bookId === book.bookId &&
      restoredSnapshot.chapter === chapter,
  )
  const hasSavedScrollOffset = Boolean(shouldRestoreSavedScroll && restoredSnapshot && restoredSnapshot.scrollY > 0)
  const latestScrollYRef = useRef<number>(
    shouldRestoreSavedScroll && restoredSnapshot ? restoredSnapshot.scrollY : 0,
  )
  const positionRef = useRef({
    historyKey,
    bookId: book.bookId,
    chapter,
    pendingRestore: shouldRestoreSavedScroll,
  })
  useEffect(() => {
    positionRef.current = {
      historyKey,
      bookId: book.bookId,
      chapter,
      pendingRestore: shouldRestoreSavedScroll && restoredForKeyRef.current !== historyKey,
    }
  }, [historyKey, book.bookId, chapter, shouldRestoreSavedScroll])

  const {
    noteBody,
    loading: loadingMarginNote,
    syncError: marginNoteSyncError,
    saveMarginNote,
  } = useMarginNotes(marginPassageKey)

  const { bookmarkKeySet, isBookmarked, toggleBookmark } = useBookmarks()
  const bibleGraph = useBibleGraph()
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive
  const [studyPanelTab, setStudyPanelTab] = useState<StudyPanelTab>(() =>
    search.notes ? 'notes' : loadDesktopStudyTab(),
  )
  const effectiveStudyTab: StudyPanelTab = bibleGraphActive ? studyPanelTab : 'notes'

  const {
    data: chapterGraphData = null,
    isPending: loadingChapterGraph,
  } = useTheographicChapter(book.bookId, chapter, bibleGraphActive)

  const {
    tags: highlightTags,
    tagMap: highlightTagMap,
    bibleHighlights,
    highlightedVerseSet,
    highlightVerses,
    toggleTagOnVerses,
    removeBibleHighlights,
    createTag,
  } = useHighlights()
  const validTagIds = useMemo(
    () => new Set(highlightTags.map((t) => t.id)),
    [highlightTags],
  )

  const isMobile = useIsMobileDrawer()
  const marginEditorHandleRef = useRef<MarginNotesEditorHandle | null>(null)
  const [desktopNotesOpenState, setDesktopNotesOpen] = useState<boolean>(
    () => Boolean(search.notes) || loadDesktopNotesOpen(),
  )
  const desktopNotesOpen = !isPublicMode && desktopNotesOpenState
  const [hasMountedDesktopNotes, setHasMountedDesktopNotes] = useState(desktopNotesOpen)
  if (desktopNotesOpen && !hasMountedDesktopNotes) {
    setHasMountedDesktopNotes(true)
  }
  const [mobileNotesOpenState, setMobileNotesOpen] = useState<boolean>(() => Boolean(search.notes))
  const mobileNotesOpen = !isPublicMode && mobileNotesOpenState
  const [mobileOpenedBySwipe, setMobileOpenedBySwipe] = useState(false)
  const touchStartRef = useRef<{
    x: number
    y: number
    time: number
    locked: boolean
    width: number
  } | null>(null)
  const peekTimerRef = useRef<number | null>(null)
  const [peekTranslateX, setPeekTranslateX] = useState<number | null>(null)
  const [isPeeking, setIsPeeking] = useState(false)

  useEffect(() => {
    return () => {
      if (peekTimerRef.current !== null) {
        window.clearTimeout(peekTimerRef.current)
      }
    }
  }, [])

  const handleSelectStudyTab = useCallback(
    (next: StudyPanelTab) => {
      setStudyPanelTab(next)
      if (!isMobile) {
        saveDesktopStudyTab(next)
      }
    },
    [isMobile],
  )

  const handleToggleNotes = () => {
    hapticTap()
    if (isMobile) {
      setMobileOpenedBySwipe(false)
      setMobileNotesOpen((prev) => !prev)
      return
    }
    setDesktopNotesOpen((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(MARGIN_NOTES_OPEN_KEY, String(next))
      } catch {
        // Ignore storage quota errors
      }
      return next
    })
  }

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      isPublicMode ||
      !isMobile ||
      mobileNotesOpen ||
      e.touches.length !== 1 ||
      Boolean(document.body.dataset.verseDrawerOpen)
    ) {
      touchStartRef.current = null
      return
    }
    if (e.target instanceof Node && !e.currentTarget.contains(e.target)) {
      // Ignore touch events bubbling through React portals (e.g. VerseContextMenu or dialogs)
      touchStartRef.current = null
      return
    }
    if (
      e.target instanceof Element &&
      e.target.closest(
        'input, textarea, select, [role="slider"], [role="dialog"], [contenteditable="true"]',
      )
    ) {
      touchStartRef.current = null
      return
    }
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current)
      peekTimerRef.current = null
    }
    const touch = e.touches[0]
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      locked: false,
      width: window.innerWidth,
    }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    if (
      !isMobile ||
      mobileNotesOpen ||
      !start ||
      e.touches.length !== 1 ||
      Boolean(document.body.dataset.verseDrawerOpen)
    ) {
      return
    }
    if (window.getSelection()?.toString().trim()) return

    const touch = e.touches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (!start.locked) {
      if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        start.locked = true
        setIsPeeking(true)
      } else if (Math.abs(dy) > 12) {
        touchStartRef.current = null
        return
      } else {
        return
      }
    }

    const pulled = Math.min(start.width, Math.max(0, -dx))
    setPeekTranslateX(start.width - pulled)
  }

  const handleTouchEnd = () => {
    const start = touchStartRef.current
    touchStartRef.current = null
    setIsPeeking(false)
    if (!isMobile || !start || !start.locked) {
      setPeekTranslateX(null)
      return
    }

    const currentX = peekTranslateX ?? start.width
    const pulled = start.width - currentX
    const elapsed = Math.max(1, Date.now() - start.time)
    const velocity = pulled / elapsed

    if (pulled > 90 || (pulled > 36 && velocity > 0.45)) {
      hapticTap()
      setPeekTranslateX(0)
      setMobileOpenedBySwipe(true)
      setMobileNotesOpen(true)
      peekTimerRef.current = window.setTimeout(() => {
        peekTimerRef.current = null
        setPeekTranslateX(null)
      }, 200)
      return
    }

    setPeekTranslateX(start.width)
    peekTimerRef.current = window.setTimeout(() => {
      peekTimerRef.current = null
      setPeekTranslateX(null)
    }, 200)
  }

  const recordBibleVisit = useRecordBibleVisit()

  useEffect(() => {
    if (biblePosition.bookId !== book.bookId || biblePosition.chapter !== chapter) {
      setBiblePosition(book.bookId, chapter)
    }
  }, [biblePosition.bookId, biblePosition.chapter, book.bookId, chapter, setBiblePosition])

  useEffect(() => {
    prefetchAdjacentChapters(queryClient, book.bookId, chapter)
  }, [queryClient, book.bookId, chapter])

  const {
    data: chapterData = null,
    isPending: loadingChapter,
    error: chapterError,
    refetch: refetchChapter,
  } = useBibleChapterQuery(book, chapter)

  const chapterMatchesCurrent = Boolean(
    chapterData &&
      chapterData.chapters.some(
        (ch) => ch.bookId === book.bookId && ch.chapterNumber === chapter,
      ),
  )

  // Restore saved scroll offset once the matching chapter finishes rendering on Back/Forward
  useEffect(() => {
    if (!shouldRestoreSavedScroll || !restoredSnapshot) return
    if (restoredForKeyRef.current === historyKey) return
    if (loadingChapter || !chapterMatchesCurrent) return

    const targetY = restoredSnapshot.scrollY
    let raf2 = 0
    let settleTimer = 0
    const raf1 = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' })
      raf2 = window.requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - targetY) > 2) {
          window.scrollTo({ top: targetY, behavior: 'instant' })
        }
        settleTimer = window.setTimeout(() => {
          if (Math.abs(window.scrollY - targetY) > 2) {
            window.scrollTo({ top: targetY, behavior: 'instant' })
          }
          restoredForKeyRef.current = historyKey
          latestScrollYRef.current = window.scrollY
          positionRef.current.pendingRestore = false
        }, 60)
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      if (raf2) window.cancelAnimationFrame(raf2)
      if (settleTimer) window.clearTimeout(settleTimer)
    }
  }, [shouldRestoreSavedScroll, restoredSnapshot, historyKey, loadingChapter, chapterMatchesCurrent])

  // Record active passage & scroll position under this history key so Back restores where the user left off
  useEffect(() => {
    const isPendingRestore = shouldRestoreSavedScroll && restoredForKeyRef.current !== historyKey
    if (!isPendingRestore && !readBiblePassageSnapshot(historyKey)) {
      latestScrollYRef.current = 0
      writeBiblePassageSnapshot(historyKey, {
        bookId: book.bookId,
        chapter,
        scrollY: 0,
      })
    }

    let rafId: number | null = null
    const handleScroll = () => {
      if (positionRef.current.pendingRestore) return
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        const y = window.scrollY
        latestScrollYRef.current = y
        const current = positionRef.current
        writeBiblePassageSnapshot(current.historyKey, {
          bookId: current.bookId,
          chapter: current.chapter,
          scrollY: y,
        })
      })
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      const current = positionRef.current
      if (!current.pendingRestore) {
        writeBiblePassageSnapshot(historyKey, {
          bookId: book.bookId,
          chapter,
          scrollY: latestScrollYRef.current,
        })
      }
    }
  }, [historyKey, book.bookId, chapter, shouldRestoreSavedScroll])

  useEffect(() => {
    if (isPublicMode || !chapterData) return

    let remainingMs = VISIT_RECORD_DELAY_MS
    let startedAt: number | null = null
    let timerId: number | null = null
    let recorded = false

    const stopTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
      if (startedAt !== null) {
        remainingMs = Math.max(0, remainingMs - (Date.now() - startedAt))
        startedAt = null
      }
    }

    const startTimer = () => {
      if (recorded || timerId !== null) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      startedAt = Date.now()
      timerId = window.setTimeout(() => {
        timerId = null
        startedAt = null
        recorded = true
        void recordBibleVisit(book.bookId, book.name, chapter)
      }, remainingMs)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startTimer()
      } else {
        stopTimer()
      }
    }

    startTimer()
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      stopTimer()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isPublicMode, chapterData, book.bookId, book.name, chapter, recordBibleVisit])

  const errorCode = chapterError
    ? chapterError instanceof Error
      ? chapterError.message
      : 'UNKNOWN_ERROR'
    : null

  const clearReferenceParams = useCallback(() => {
    const hasRefParams =
      search.verse !== undefined ||
      search.endVerse !== undefined ||
      search.fromBook !== undefined ||
      search.fromChapter !== undefined ||
      search.fromVerse !== undefined ||
      search.fromSearch !== undefined ||
      search.fromSearchTestament !== undefined ||
      search.fromSearchBook !== undefined ||
      search.fromSearchMode !== undefined
    if (!hasRefParams) return
    void navigate({
      to: '/bible',
      search: (prev) => ({
        book: prev.book,
        chapter: prev.chapter,
        ...(prev.notes ? { notes: prev.notes } : {}),
      }),
      replace: true,
      resetScroll: false,
    })
  }, [
    navigate,
    search.verse,
    search.endVerse,
    search.fromBook,
    search.fromChapter,
    search.fromVerse,
    search.fromSearch,
    search.fromSearchTestament,
    search.fromSearchBook,
    search.fromSearchMode,
  ])

  const {
    passageContainerRef,
    selectedVerse,
    savingQuote,
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    selectVerseRange,
    addSelectedVerseToMarginNote,
    copySelectedVerse,
    shareSelectedVerse,
    createPrayerFromSelectedVerse,
    clearSelection,
  } = useVerseSelection({
    passageRef: `${book.name} ${chapter}`,
    onSelectionDismissed: clearReferenceParams,
    onCreatePrayer: ({ quote, reference }) => {
      saveNewPrayerDraft({ title: reference, body: `${quote}\n\n` })
      void navigate({ to: '/pray/new', search: { from: 'verse' } })
    },
    onAddToMarginNote: async (quote) => {
      if (loadingMarginNote) {
        throw new Error('Margin notes are still loading. Please try again.')
      }
      const existing = (marginEditorHandleRef.current?.getDraft() ?? noteBody).trim()
      const nextBody = existing ? `${existing}\n\n${quote}` : quote
      await saveMarginNote(marginPassageKey, nextBody)
      marginEditorHandleRef.current?.setExternalBody(nextBody)
      if (isMobile) {
        setMobileOpenedBySwipe(false)
        setStudyPanelTab('notes')
        setMobileNotesOpen(true)
      } else {
        setStudyPanelTab('notes')
        saveDesktopStudyTab('notes')
        setDesktopNotesOpen(true)
        try {
          window.localStorage.setItem(MARGIN_NOTES_OPEN_KEY, 'true')
        } catch {
          // Ignore storage quota errors
        }
      }
    },
  })

  const { highlightedFootnoteId, highlightFootnote } = useHighlightedFootnote({
    passageData: chapterData,
    selectedVerse,
    selectVerseRange,
  })

  const highlightControl: VerseHighlightControl | null = useMemo(() => {
    if (isPublicMode || !selectedVerse) return null
    const bibleKeys = selectedVerse.items
      .filter((item) => item.bookId)
      .map((item) => makeBibleHighlightKey(item.bookId, item.chapter, item.verse))
    if (bibleKeys.length === 0) return null

    const summary = resolveBibleSelectionHighlightSummary(
      bibleKeys,
      bibleHighlights,
      validTagIds,
    )

    return {
      tags: highlightTags,
      summary,
      onToggleHighlight: async () => {
        if (summary.highlightState === 'all') {
          await removeBibleHighlights(bibleKeys)
          showToast({ message: `Removed highlight for ${selectedVerse.reference}` })
        } else {
          await highlightVerses(bibleKeys)
          showToast({ message: `Highlighted ${selectedVerse.reference}` })
        }
      },
      onRemoveHighlight: async () => {
        await removeBibleHighlights(bibleKeys)
        showToast({ message: `Removed highlight for ${selectedVerse.reference}` })
      },
      onToggleTag: async (tagId) => {
        const added = await toggleTagOnVerses(bibleKeys, tagId)
        const tagName = highlightTagMap.get(tagId)?.name
        if (tagName) {
          showToast({
            message: added
              ? `Tagged ${selectedVerse.reference} with ${tagName}`
              : `Removed tag ${tagName} from ${selectedVerse.reference}`,
          })
        }
      },
      onCreateTag: async (name) => {
        const created = await createTag(name)
        const added = await toggleTagOnVerses(bibleKeys, created.id)
        if (!added) {
          await toggleTagOnVerses(bibleKeys, created.id)
        }
        showToast({ message: `Tagged ${selectedVerse.reference} with ${created.name}` })
      },
    }
  }, [
    isPublicMode,
    selectedVerse,
    highlightTags,
    highlightTagMap,
    bibleHighlights,
    validTagIds,
    highlightVerses,
    toggleTagOnVerses,
    removeBibleHighlights,
    createTag,
    showToast,
  ])

  const bookmarkControl: VerseBookmarkControl | null = useMemo(() => {
    if (isPublicMode || !selectedVerse) return null
    const firstVerse = selectedVerse.items[0]
    if (!firstVerse?.bookId) return null
    const reference = `${firstVerse.book} ${firstVerse.chapter}:${firstVerse.verse}`
    return {
      bookmarked: isBookmarked(firstVerse.bookId, firstVerse.chapter, firstVerse.verse),
      reference,
      onToggle: async () => {
        const added = await toggleBookmark(firstVerse.bookId, firstVerse.chapter, firstVerse.verse)
        showToast({
          message: added ? `Bookmarked ${reference}` : `Removed bookmark ${reference}`,
        })
      },
    }
  }, [isPublicMode, selectedVerse, isBookmarked, toggleBookmark, showToast])

  const referencedVerseStart =
    search.verse !== undefined &&
    (!searchBook || searchBook.bookId === book.bookId) &&
    (search.chapter === undefined || search.chapter === chapter)
      ? search.verse
      : undefined
  const referencedVerseEnd =
    referencedVerseStart !== undefined
      ? Math.max(referencedVerseStart, search.endVerse ?? referencedVerseStart)
      : undefined
  const referencedNavKey =
    referencedVerseStart !== undefined
      ? `${book.bookId}:${chapter}:${referencedVerseStart}:${referencedVerseEnd}:${search.fromBook ?? ''}:${search.fromChapter ?? ''}:${search.fromVerse ?? ''}:${search.fromSearch ?? ''}`
      : null
  const lastAppliedNavKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!referencedNavKey || !chapterData || referencedVerseStart === undefined) return
    if (hasSavedScrollOffset) return
    if (isMobile && mobileNotesOpen) return
    if (lastAppliedNavKeyRef.current === referencedNavKey) return

    const applied = selectVerseRange(
      book.name,
      chapter,
      referencedVerseStart,
      referencedVerseEnd,
      { silent: true },
    )
    if (applied) {
      lastAppliedNavKeyRef.current = referencedNavKey
    }
  }, [
    book.name,
    chapter,
    chapterData,
    hasSavedScrollOffset,
    isMobile,
    mobileNotesOpen,
    referencedNavKey,
    referencedVerseEnd,
    referencedVerseStart,
    selectVerseRange,
  ])

  const fromBook = getBibleBook(search.fromBook)
  const returnTarget =
    fromBook && search.fromChapter !== undefined
      ? {
          kind: 'passage' as const,
          bookId: fromBook.bookId,
          bookName: fromBook.name,
          chapter: clampChapter(fromBook, search.fromChapter),
          verse: search.fromVerse,
        }
      : search.fromSearch
        ? {
            kind: 'search' as const,
            query: search.fromSearch,
            testament: search.fromSearchTestament,
            book: search.fromSearchBook,
            mode: search.fromSearchMode,
          }
        : null
  const showReturnTarget = Boolean(returnTarget && (!isMobile || !mobileNotesOpen))

  const contextReturnTarget =
    showReturnTarget && returnTarget
      ? returnTarget.kind === 'passage'
        ? {
            label:
              returnTarget.verse !== undefined
                ? `${returnTarget.bookName} ${returnTarget.chapter}:${returnTarget.verse}`
                : `${returnTarget.bookName} ${returnTarget.chapter}`,
            onReturn: () => {
              hapticTap()
              clearSelection()
              void navigate({
                to: '/bible',
                search: {
                  book: returnTarget.bookId,
                  chapter: returnTarget.chapter,
                  ...(returnTarget.verse !== undefined ? { verse: returnTarget.verse } : {}),
                },
              })
            },
          }
        : {
            label: `“${returnTarget.query}”`,
            buttonLabel: 'Back to search results',
            onReturn: () => {
              hapticTap()
              clearSelection()
              void navigate({
                to: '/bible/search',
                search: {
                  q: returnTarget.query,
                  ...(returnTarget.testament ? { testament: returnTarget.testament } : {}),
                  ...(returnTarget.book ? { book: returnTarget.book } : {}),
                  ...(returnTarget.mode === 'semantic' ? { mode: returnTarget.mode } : {}),
                },
              })
            },
          }
      : null

  const prevTarget = getAdjacentChapter(book.bookId, chapter, -1)
  const nextTarget = getAdjacentChapter(book.bookId, chapter, 1)

  const goToChapter = (
    targetBook: BibleBook,
    targetChapter: number,
    options?: { autoplayIfOpen?: boolean },
  ) => {
    if (
      options?.autoplayIfOpen &&
      isAudioOpen &&
      audioPassageKey === currentAudioKey &&
      isAudioPlaying
    ) {
      const targetKey = `bible:${targetBook.bookId}:${targetChapter}`
      const cached = queryClient.getQueryData<BsbPassageResult>(
        bibleChapterQueryKey(targetBook.bookId, targetChapter),
      )
      requestAutoplayForPassage(targetKey, cached)
    }

    setSnapshotState({ key: historyKey, snapshot: null })
    writeBiblePassageSnapshot(historyKey, {
      bookId: targetBook.bookId,
      chapter: targetChapter,
      scrollY: 0,
    })

    void navigate({
      to: '/bible',
      search: { book: targetBook.bookId, chapter: targetChapter },
      replace: true,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openBrowse = (initialView: 'books' | 'chapters') => {
    hapticTap()
    void navigate({
      to: '/bible/browse',
      search: {
        book: book.bookId,
        chapter,
        view: initialView === 'chapters' ? 'chapters' : undefined,
      },
    })
  }

  const selectedVerseEntities = useMemo(() => {
    if (!bibleGraphActive || !selectedVerse || !chapterGraphData) return undefined
    const verses = selectedVerse.items
      .filter((item) => item.bookId === book.bookId && item.chapter === chapter)
      .map((item) => item.verse)
    return getEntitiesForVerses(chapterGraphData, verses)
  }, [bibleGraphActive, selectedVerse, chapterGraphData, book.bookId, chapter])

  const hasNotes = noteBody.trim().length > 0
  const isChapterBookmarked = !isPublicMode && isBookmarked(book.bookId, chapter)
  const hasAudio = Boolean(
    chapterData?.chapters.some((ch) => Object.keys(ch.audioLinks).length > 0),
  )
  const isCurrentAudioOpen = isAudioOpen && audioPassageKey === currentAudioKey
  const isCurrentAudioPlaying = isCurrentAudioOpen && isAudioPlaying

  const handleToggleCurrentBookmark = async () => {
    const added = await toggleBookmark(book.bookId, chapter)
    showToast({
      message: added
        ? `Bookmarked ${book.name} ${chapter}`
        : `Removed bookmark ${book.name} ${chapter}`,
    })
  }

  const showAudioAction = hasAudio && Boolean(chapterData)
  const hasHeaderActions = !isPublicMode || showAudioAction

  const renderChapterBar = (variant: 'header' | 'sticky') => {
    const isSticky = variant === 'sticky'

    return (
      <div
        className={cn(
          'flex items-center justify-between',
          isSticky
            ? 'gap-2 px-3 py-1.5 sm:gap-3 sm:px-4 sm:py-2'
            : 'gap-3 px-4 py-3.5 sm:px-7 sm:py-4',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center -ml-2">
            <button
              type="button"
              onClick={() => openBrowse('books')}
              aria-label={`Choose Bible book (currently ${book.name})`}
              className={cn(
                'inline-flex min-w-0 cursor-pointer items-center rounded-l-lg rounded-r-md pl-2 pr-1 font-serif font-semibold leading-tight tracking-tight text-foreground transition-colors active:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hover:bg-accent/60 sm:hover:text-primary',
                isSticky ? 'min-h-9 text-base sm:text-lg' : 'min-h-8 py-0.5 text-xl',
              )}
            >
              <span className="truncate">{book.name}</span>
            </button>

            <button
              type="button"
              onClick={() => openBrowse(book.chapters > 1 ? 'chapters' : 'books')}
              aria-label={
                book.chapters > 1
                  ? `Choose chapter (currently chapter ${chapter} of ${book.chapters})`
                  : `${book.name} has 1 chapter; choose another book`
              }
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-l-md rounded-r-lg pl-1 pr-2.5 font-serif font-semibold leading-tight tabular-nums tracking-tight text-foreground transition-colors active:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hover:bg-accent/60 sm:hover:text-primary',
                isSticky ? 'min-h-9 text-base sm:text-lg' : 'min-h-8 py-0.5 text-xl',
              )}
            >
              {chapter}
            </button>
          </div>
          {!isSticky && (
            <p className="text-xs text-muted-foreground">Berean Standard Bible</p>
          )}
        </div>

        {hasHeaderActions && (
          <div className={cn('flex shrink-0 items-center', isSticky ? 'gap-1 sm:gap-1.5' : 'gap-1.5')}>
            {!isPublicMode && (
              <>
                <Button
                  type="button"
                  variant={isChapterBookmarked ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-9 w-9 shrink-0 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
                  onClick={() => {
                    hapticTap()
                    void handleToggleCurrentBookmark()
                  }}
                  aria-label={
                    isChapterBookmarked
                      ? `Remove bookmark for ${book.name} ${chapter}`
                      : `Bookmark ${book.name} ${chapter}`
                  }
                  aria-pressed={isChapterBookmarked}
                >
                  <Bookmark
                    className={cn('h-3.5 w-3.5', isChapterBookmarked && 'fill-current text-primary')}
                  />
                  <span className="hidden sm:inline">
                    {isChapterBookmarked ? 'Saved' : 'Bookmark'}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant={!isMobile && desktopNotesOpen ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-9 w-9 shrink-0 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
                  onClick={handleToggleNotes}
                  aria-label={
                    !isMobile && desktopNotesOpen ? 'Hide margin notes' : 'Open margin notes'
                  }
                  aria-pressed={!isMobile && desktopNotesOpen}
                >
                  <Feather
                    className={cn('h-3.5 w-3.5', hasNotes && 'text-primary sm:text-current')}
                  />
                  <span className="hidden sm:inline">Notes</span>
                  {hasNotes && !desktopNotesOpen && (
                    <span
                      aria-hidden="true"
                      className="hidden h-1.5 w-1.5 rounded-full bg-primary sm:inline-block"
                    />
                  )}
                </Button>
              </>
            )}

            {showAudioAction && chapterData && (
              <Button
                type="button"
                variant={isCurrentAudioOpen ? 'secondary' : 'ghost'}
                size="sm"
                className="h-9 w-9 shrink-0 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
                onClick={() => {
                  hapticTap()
                  if (!isCurrentAudioOpen) {
                    startPassage(chapterData, currentAudioKey)
                  } else {
                    togglePlayPause()
                  }
                }}
                aria-label={
                  isCurrentAudioPlaying ? 'Pause passage audio' : 'Listen to passage audio'
                }
              >
                {isCurrentAudioPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Headphones className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isCurrentAudioPlaying ? 'Pause' : 'Listen'}
                </span>
              </Button>
            )}
          </div>
        )}
      </div>
    )
  }

  const chapterFooterActions: CardFooterActionItem[] = []
  if (prevTarget) {
    chapterFooterActions.push({
      id: `prev-${prevTarget.book.bookId}-${prevTarget.chapter}`,
      eyebrow: 'Previous',
      label: `${prevTarget.book.name} ${prevTarget.chapter}`,
      leadingIcon: <ArrowLeft className="h-4 w-4" />,
      align: 'start',
      onClick: () => {
        hapticTap()
        goToChapter(prevTarget.book, prevTarget.chapter, { autoplayIfOpen: true })
      },
    })
  }
  if (nextTarget) {
    chapterFooterActions.push({
      id: `next-${nextTarget.book.bookId}-${nextTarget.chapter}`,
      eyebrow: 'Next',
      label: `${nextTarget.book.name} ${nextTarget.chapter}`,
      trailingIcon: <ArrowRight className="h-4 w-4" />,
      align: 'end',
      emphasis: 'primary',
      onClick: () => {
        hapticTap()
        goToChapter(nextTarget.book, nextTarget.chapter, { autoplayIfOpen: true })
      },
    })
  }

  return (
    <div
      className="space-y-4"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="md:flex md:items-start md:justify-center">
        <div className="min-w-0 md:w-full md:max-w-2xl md:flex-1">
          <PassageCard
            passageKey={currentAudioKey}
            loadingLabel={`${book.name} ${chapter}`}
            passageData={chapterData}
            loading={loadingChapter}
            errorCode={errorCode}
            readingSettings={readingSettings}
            topBar={renderChapterBar('header')}
            stickyTopBar={renderChapterBar('sticky')}
            selectable={!isPublicMode}
            highlightedVerses={isPublicMode ? undefined : highlightedVerseSet}
            bookmarkedVerses={isPublicMode ? undefined : bookmarkKeySet}
            onFootnoteClick={highlightFootnote}
            passageContainerRef={passageContainerRef}
            onMouseMove={handlePassageMouseMove}
            onMouseLeave={clearHoverHighlight}
            onClick={handlePassageClick}
            onRetry={() => {
              void refetchChapter()
            }}
            footer={<CardFooterActions actions={chapterFooterActions} />}
          />
        </div>

        {!isPublicMode && !isMobile && (
          <div
            aria-hidden={!desktopNotesOpen}
            inert={!desktopNotesOpen}
            className={cn(
              'overflow-hidden md:sticky md:top-16 md:h-[calc(100dvh-10rem)] md:min-h-[320px] md:shrink-0 md:transition-[width,margin-left,opacity,transform] md:duration-300 md:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
              desktopNotesOpen
                ? 'md:ml-5 md:w-[320px] lg:w-[360px] md:translate-x-0 md:opacity-100'
                : 'pointer-events-none md:ml-0 md:w-0 md:translate-x-4 md:opacity-0',
            )}
          >
            <div className="flex h-full flex-col gap-2 md:w-[320px] lg:w-[360px]">
              {hasMountedDesktopNotes && (
                <>
                  {bibleGraphActive && (
                    <SegmentedControl
                      size="sm"
                      ariaLabel="Study panel view"
                      options={DESKTOP_STUDY_TABS}
                      value={effectiveStudyTab}
                      onChange={handleSelectStudyTab}
                    />
                  )}
                  {effectiveStudyTab === 'context' ? (
                    <ChapterContextPanel
                      bookId={book.bookId}
                      chapter={chapter}
                      passageTitle={`${book.name} ${chapter}`}
                      chapterData={chapterGraphData}
                      loading={loadingChapterGraph}
                      onSelectVerse={(v) => {
                        selectVerseRange(book.name, chapter, v, v)
                      }}
                      onClose={handleToggleNotes}
                    />
                  ) : (
                    <MarginNotesPanel
                      passageKey={marginPassageKey}
                      passageTitle={`${book.name} ${chapter}`}
                      noteBody={noteBody}
                      loading={loadingMarginNote}
                      syncError={marginNoteSyncError}
                      onSave={saveMarginNote}
                      onClose={handleToggleNotes}
                      editorHandleRef={marginEditorHandleRef}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <ReadingWatermark />

      {!isPublicMode && isMobile && (
        <MobileMarginNotesDrawer
          open={mobileNotesOpen}
          openedBySwipe={mobileOpenedBySwipe}
          peekTranslateX={peekTranslateX}
          isPeeking={isPeeking}
          bookId={book.bookId}
          chapter={chapter}
          passageKey={marginPassageKey}
          passageTitle={`${book.name} ${chapter}`}
          noteBody={noteBody}
          loading={loadingMarginNote}
          syncError={marginNoteSyncError}
          onSave={saveMarginNote}
          bibleGraphActive={bibleGraphActive}
          activeTab={effectiveStudyTab}
          onTabChange={setStudyPanelTab}
          chapterGraphData={chapterGraphData}
          loadingChapterGraph={loadingChapterGraph}
          onSelectVerse={(v) => {
            selectVerseRange(book.name, chapter, v, v)
          }}
          onClose={() => setMobileNotesOpen(false)}
        />
      )}

      <VerseContextMenu
        selectedVerse={selectedVerse}
        passageData={chapterData}
        highlightedFootnoteId={highlightedFootnoteId}
        enableFootnoteReferrerReturn
        savingQuote={savingQuote}
        errorMessage={saveError}
        desktopMarginNotesOpen={desktopNotesOpen}
        returnTarget={contextReturnTarget}
        highlightControl={highlightControl}
        bookmarkControl={bookmarkControl}
        verseEntities={selectedVerseEntities}
        onSelectEntity={
          bibleGraphActive
            ? (entity) => {
                clearSelection()
                clearReferenceParams()
                void navigate({
                  to: '/bible/graph/$type/$id',
                  params: { type: entity.type, id: entity.id },
                })
                window.scrollTo({ top: 0 })
              }
            : undefined
        }
        onCopy={() => void copySelectedVerse()}
        onShare={() => void shareSelectedVerse()}
        onCreateImage={
          selectedVerse
            ? () => {
                hapticTap()
                saveVerseImageDraft({
                  text: selectedVerse.groups.map((g) => g.text).join('\n\n'),
                  reference: selectedVerse.reference,
                })
                clearSelection()
                clearReferenceParams()
                void navigate({ to: '/bible/verse-image' })
              }
            : undefined
        }
        onCreatePrayer={isPublicMode ? undefined : () => void createPrayerFromSelectedVerse()}
        onAddToMarginNote={isPublicMode ? undefined : () => void addSelectedVerseToMarginNote()}
        onClearSelection={() => {
          clearSelection()
          clearReferenceParams()
        }}
      />
    </div>
  )
}

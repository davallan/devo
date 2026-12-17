import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Feather,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import {
  MarginNotesPanel,
  type MarginNotesEditorHandle,
  type MarginNotesTab,
} from '@/features/bible/components/MarginNotesPanel'
import { MobileMarginNotesDrawer } from '@/features/bible/components/MobileMarginNotesDrawer'
import { PassageCard } from '@/features/bible/components/PassageCard'
import { ReadingWatermark } from '@/features/bible/components/ReadingWatermark'
import { VerseContextMenu } from '@/features/bible/components/VerseContextMenu'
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
import { useChapterCrossReferencesQuery } from '@/features/bible/hooks/useBibleStudyData'
import type { BibleStudyData } from '@/features/bible/components/BibleStudyPanel'
import { useRecordBibleVisit } from '@/features/bible/hooks/useBibleHistory'
import { useMarginNotes } from '@/features/bible/hooks/useMarginNotes'
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { saveNewPrayerDraft } from '@/features/prayers/lib/prayerDraft'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const MARGIN_NOTES_OPEN_KEY = 'devo:margin_notes_open'
const MARGIN_NOTES_TAB_KEY = 'devo:margin_notes_tab'
const MOBILE_DRAWER_QUERY = '(max-width: 767px)'
const VISIT_RECORD_DELAY_MS = 10_000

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

function loadNotesTab(): MarginNotesTab {
  if (typeof window === 'undefined') return 'notes'
  try {
    return window.localStorage.getItem(MARGIN_NOTES_TAB_KEY) === 'study' ? 'study' : 'notes'
  } catch {
    return 'notes'
  }
}

function saveNotesTab(tab: MarginNotesTab): void {
  try {
    window.localStorage.setItem(MARGIN_NOTES_TAB_KEY, tab)
  } catch {
    // Ignore storage quota errors
  }
}

export function FullBiblePage() {
  const search = useSearch({ from: '/bible/' })
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { readingSettings, biblePosition, setBiblePosition } = usePreferences()
  const {
    isOpen: isAudioOpen,
    passageKey: audioPassageKey,
    isPlaying: isAudioPlaying,
    requestAutoplayForPassage,
  } = usePassageAudio()

  const searchBook = getBibleBook(search.book)
  const book = searchBook ?? getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const chapter = clampChapter(book, searchBook ? search.chapter : biblePosition.chapter)
  const marginPassageKey = `${book.bookId}:${chapter}`
  const currentAudioKey = `bible:${book.bookId}:${chapter}`

  const {
    noteBody,
    loading: loadingMarginNote,
    syncError: marginNoteSyncError,
    saveMarginNote,
  } = useMarginNotes(marginPassageKey)

  const isMobile = useIsMobileDrawer()
  const marginEditorHandleRef = useRef<MarginNotesEditorHandle | null>(null)
  const [desktopNotesOpen, setDesktopNotesOpen] = useState<boolean>(
    () => Boolean(search.notes) || loadDesktopNotesOpen(),
  )
  const [mobileNotesOpen, setMobileNotesOpen] = useState<boolean>(() => Boolean(search.notes))
  const [notesTab, setNotesTab] = useState<MarginNotesTab>(() =>
    search.notes ? 'notes' : loadNotesTab(),
  )
  const handleNotesTabChange = (nextTab: MarginNotesTab) => {
    setNotesTab(nextTab)
    saveNotesTab(nextTab)
  }
  const [highlightedFootnoteId, setHighlightedFootnoteId] = useState<number | null>(null)
  const highlightTimerRef = useRef<number | null>(null)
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
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current)
      }
    }
  }, [])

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
    if (!isMobile || mobileNotesOpen || e.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    if (
      e.target instanceof Element &&
      e.target.closest('input, textarea, select, [role="slider"], [contenteditable="true"]')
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
    if (!isMobile || mobileNotesOpen || !start || e.touches.length !== 1) return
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

  useEffect(() => {
    if (!chapterData) return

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
  }, [chapterData, book.bookId, book.name, chapter, recordBibleVisit])

  const errorCode = chapterError
    ? chapterError instanceof Error
      ? chapterError.message
      : 'UNKNOWN_ERROR'
    : null

  const {
    passageContainerRef,
    selectedVerse,
    savingQuote,
    addedFeedback,
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    selectVerseRange,
    addSelectedVerseToMarginNote,
    createPrayerFromSelectedVerse,
    clearSelection,
  } = useVerseSelection({
    passageRef: `${book.name} ${chapter}`,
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
      handleNotesTabChange('notes')
      if (isMobile) {
        setMobileOpenedBySwipe(false)
        setMobileNotesOpen(true)
      } else {
        setDesktopNotesOpen(true)
        try {
          window.localStorage.setItem(MARGIN_NOTES_OPEN_KEY, 'true')
        } catch {
          // Ignore storage quota errors
        }
      }
    },
  })

  const chapterFootnotes = chapterData?.chapters[0]?.chapter.footnotes ?? []
  const isNotesOpen = isMobile ? mobileNotesOpen : desktopNotesOpen
  const isStudyTabActive = isNotesOpen && notesTab === 'study'
  // On mobile the drawer overlays the passage, so keep verse numbers and footnote
  // superscripts visible while reading whenever Study mode is the remembered tab.
  const showStudyMarkers = (isMobile || desktopNotesOpen) && notesTab === 'study'
  const {
    data: crossRefs = [],
    isLoading: loadingCrossRefs,
    isError: crossRefsError,
  } = useChapterCrossReferencesQuery(book.bookId, chapter, isStudyTabActive)

  const selectedStudyVerses = useMemo(() => {
    if (!selectedVerse) return undefined
    const verses = new Set<number>()
    for (const key of selectedVerse.keys) {
      const [keyBook, keyChapter, keyVerse] = key.split('|')
      if (keyBook === book.name && Number(keyChapter) === chapter) {
        const verseNum = Number.parseInt(keyVerse ?? '', 10)
        if (Number.isFinite(verseNum)) verses.add(verseNum)
      }
    }
    return verses.size > 0 ? [...verses].sort((a, b) => a - b) : undefined
  }, [selectedVerse, book.name, chapter])

  const handleSelectStudyVerse = (verse: number) => {
    selectVerseRange(book.name, chapter, verse)
    if (isMobile) {
      setMobileOpenedBySwipe(false)
      setMobileNotesOpen(false)
    }
  }

  const studyData: BibleStudyData = {
    bookId: book.bookId,
    chapter,
    footnotes: chapterFootnotes,
    loadingChapter,
    highlightedFootnoteId,
    crossRefs,
    loadingCrossRefs,
    crossRefsError,
    selectedVerses: selectedStudyVerses,
    selectedVerseLabel: selectedVerse?.reference ?? null,
    onSelectVerse: handleSelectStudyVerse,
    onClearVerseSelection: selectedStudyVerses ? clearSelection : undefined,
  }
  const effectiveReadingSettings =
    showStudyMarkers && !readingSettings.showVerseNumbers
      ? { ...readingSettings, showVerseNumbers: true }
      : readingSettings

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
      ? `${book.bookId}:${chapter}:${referencedVerseStart}:${referencedVerseEnd}:${search.fromBook ?? ''}:${search.fromChapter ?? ''}:${search.fromVerse ?? ''}`
      : null
  const lastAppliedNavKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!referencedNavKey || !chapterData || referencedVerseStart === undefined) return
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
          bookId: fromBook.bookId,
          bookName: fromBook.name,
          chapter: clampChapter(fromBook, search.fromChapter),
          verse: search.fromVerse,
        }
      : null
  const returnKey = returnTarget
    ? `${book.bookId}:${chapter}:${returnTarget.bookId}:${returnTarget.chapter}:${returnTarget.verse ?? ''}`
    : null
  const [dismissedReturnKey, setDismissedReturnKey] = useState<string | null>(null)
  const showReturnBanner = Boolean(
    returnTarget && returnKey && dismissedReturnKey !== returnKey,
  )
  const returnLabel = returnTarget
    ? `${returnTarget.bookName} ${returnTarget.chapter}${returnTarget.verse !== undefined ? `:${returnTarget.verse}` : ''}`
    : ''

  const handleReturnToReferrer = () => {
    if (!returnTarget) return
    hapticTap()
    void navigate({
      to: '/bible',
      search: { book: returnTarget.bookId, chapter: returnTarget.chapter },
    })
  }

  const handleFootnoteClick = (noteId: number) => {
    hapticTap()
    handleNotesTabChange('study')
    setHighlightedFootnoteId(noteId)
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current)
    }
    highlightTimerRef.current = window.setTimeout(() => {
      highlightTimerRef.current = null
      setHighlightedFootnoteId(null)
    }, 2200)

    if (isMobile) {
      setMobileOpenedBySwipe(false)
      setMobileNotesOpen(true)
    } else if (!desktopNotesOpen) {
      setDesktopNotesOpen(true)
      try {
        window.localStorage.setItem(MARGIN_NOTES_OPEN_KEY, 'true')
      } catch {
        // Ignore storage quota errors
      }
    }
  }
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

  const hasNotes = noteBody.trim().length > 0

  return (
    <div
      className="space-y-4"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 md:mx-auto md:transition-[max-width] md:duration-300 md:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          desktopNotesOpen ? 'md:max-w-5xl' : 'md:max-w-2xl',
        )}
      >
        {prevTarget ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              hapticTap()
              goToChapter(prevTarget.book, prevTarget.chapter, { autoplayIfOpen: true })
            }}
            aria-label={`Previous chapter: ${prevTarget.book.name} ${prevTarget.chapter}`}
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
        ) : (
          <span className="h-9 w-9 shrink-0" aria-hidden="true" />
        )}

        <div className="flex flex-col items-center gap-0.5 text-center">
          <button
            type="button"
            onClick={() => openBrowse('books')}
            aria-label="Choose Bible book and chapter"
            className="cursor-pointer font-serif text-xl font-semibold leading-tight tracking-tight transition-colors hover:text-primary"
          >
            {book.name} {chapter}
          </button>

          {book.chapters > 1 ? (
            <button
              type="button"
              onClick={() => openBrowse('chapters')}
              className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Chapter {chapter} of {book.chapters}
            </button>
          ) : (
            <span className="text-xs text-muted-foreground">1 chapter</span>
          )}
        </div>

        {nextTarget ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              hapticTap()
              goToChapter(nextTarget.book, nextTarget.chapter, { autoplayIfOpen: true })
            }}
            aria-label={`Next chapter: ${nextTarget.book.name} ${nextTarget.chapter}`}
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        ) : (
          <span className="h-9 w-9 shrink-0" aria-hidden="true" />
        )}
      </div>

      <div className="md:flex md:items-start md:justify-center">
        <div className="min-w-0 md:w-full md:max-w-2xl md:flex-1">
          <PassageCard
            passageKey={`bible:${book.bookId}:${chapter}`}
            loadingLabel={`${book.name} ${chapter}`}
            passageData={chapterData}
            loading={loadingChapter}
            errorCode={errorCode}
            readingSettings={effectiveReadingSettings}
            showFootnotes={showStudyMarkers}
            onFootnoteClick={handleFootnoteClick}
            passageContainerRef={passageContainerRef}
            onMouseMove={handlePassageMouseMove}
            onMouseLeave={clearHoverHighlight}
            onClick={handlePassageClick}
            onRetry={() => {
              void refetchChapter()
            }}
            headerActions={
              <Button
                type="button"
                variant={!isMobile && desktopNotesOpen ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 w-7 shrink-0 gap-1.5 px-0 text-xs sm:w-auto sm:px-2.5"
                onClick={handleToggleNotes}
                aria-label={
                  !isMobile && desktopNotesOpen ? 'Hide margin notes' : 'Open margin notes'
                }
                aria-pressed={!isMobile && desktopNotesOpen}
              >
                <Feather
                  className={cn(
                    'h-3.5 w-3.5',
                    hasNotes && 'text-primary sm:text-current',
                  )}
                />
                <span className="hidden sm:inline">Notes</span>
                {hasNotes && !desktopNotesOpen && (
                  <span
                    aria-hidden="true"
                    className="hidden h-1.5 w-1.5 rounded-full bg-primary sm:inline-block"
                  />
                )}
              </Button>
            }
            footer={
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                {prevTarget ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-w-0 max-w-full"
                    onClick={() => {
                      hapticTap()
                      goToChapter(prevTarget.book, prevTarget.chapter, { autoplayIfOpen: true })
                    }}
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {prevTarget.book.name} {prevTarget.chapter}
                    </span>
                  </Button>
                ) : (
                  <span />
                )}

                {nextTarget && (
                  <Button
                    type="button"
                    size="sm"
                    className="min-w-0 max-w-full"
                    onClick={() => {
                      hapticTap()
                      goToChapter(nextTarget.book, nextTarget.chapter, { autoplayIfOpen: true })
                    }}
                  >
                    <span className="truncate">
                      {nextTarget.book.name} {nextTarget.chapter}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Button>
                )}
              </div>
            }
          />
        </div>

        {!isMobile && (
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
            <div className="h-full md:w-[320px] lg:w-[360px]">
              <MarginNotesPanel
                passageKey={marginPassageKey}
                passageTitle={`${book.name} ${chapter}`}
                noteBody={noteBody}
                loading={loadingMarginNote}
                syncError={marginNoteSyncError}
                studyData={studyData}
                activeTab={notesTab}
                onTabChange={handleNotesTabChange}
                onSave={saveMarginNote}
                onClose={handleToggleNotes}
                editorHandleRef={marginEditorHandleRef}
              />
            </div>
          </div>
        )}
      </div>

      <ReadingWatermark />

      {isMobile && (
        <MobileMarginNotesDrawer
          open={mobileNotesOpen}
          openedBySwipe={mobileOpenedBySwipe}
          peekTranslateX={peekTranslateX}
          isPeeking={isPeeking}
          passageKey={marginPassageKey}
          passageTitle={`${book.name} ${chapter}`}
          noteBody={noteBody}
          loading={loadingMarginNote}
          syncError={marginNoteSyncError}
          studyData={studyData}
          activeTab={notesTab}
          onTabChange={handleNotesTabChange}
          onSave={saveMarginNote}
          onClose={() => setMobileNotesOpen(false)}
        />
      )}

      <VerseContextMenu
        selectedVerse={selectedVerse}
        savingQuote={savingQuote}
        addedFeedback={addedFeedback}
        errorMessage={saveError}
        hasFloatingNav={false}
        onCreatePrayer={() => void createPrayerFromSelectedVerse()}
        onAddToMarginNote={() => void addSelectedVerseToMarginNote()}
        onClearSelection={clearSelection}
      />

      {showReturnBanner &&
        returnTarget &&
        createPortal(
          <div
            role="region"
            aria-label={`Return to ${returnLabel}`}
            className={cn(
              'fixed left-1/2 z-40 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-border/80 bg-popover/95 py-1.5 pl-2.5 pr-1.5 text-popover-foreground shadow-lg backdrop-blur-md transition-[bottom] duration-200 dark:border-foreground/15',
              selectedVerse
                ? 'bottom-[calc(11.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[9.5rem]'
                : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6',
            )}
          >
            <button
              type="button"
              onClick={handleReturnToReferrer}
              className="inline-flex min-w-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">Back to {returnLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap()
                setDismissedReturnKey(returnKey)
              }}
              aria-label={`Dismiss return to ${returnLabel}`}
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

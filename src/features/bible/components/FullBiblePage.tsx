import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { PassageCard } from '@/features/bible/components/PassageCard'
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
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { hapticTap } from '@/lib/haptics'

export function FullBiblePage() {
  const search = useSearch({ from: '/bible/' })
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { readingSettings, biblePosition, setBiblePosition } = usePreferences()
  const { isOpen: isAudioOpen, requestAutoplayForPassage } = usePassageAudio()
  const { activeDateKey } = useActiveDate()
  const { currentEntry: activeReflection, saveReflection } = useReflections(activeDateKey)

  const searchBook = getBibleBook(search.book)
  const book = searchBook ?? getBibleBook(biblePosition.bookId) ?? BIBLE_BOOKS[0]
  const chapter = clampChapter(book, searchBook ? search.chapter : biblePosition.chapter)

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
    addSelectedVerseToReflection,
    clearSelection,
  } = useVerseSelection({
    passageRef: `${book.name} ${chapter}`,
    onAddQuote: async (quote) => {
      const existing = (activeReflection?.body ?? '').trim()
      const nextBody = existing ? `${existing}\n\n${quote}` : quote
      await saveReflection(activeDateKey, activeReflection?.title ?? '', nextBody)
    },
  })

  const prevTarget = getAdjacentChapter(book.bookId, chapter, -1)
  const nextTarget = getAdjacentChapter(book.bookId, chapter, 1)

  const goToChapter = (
    targetBook: BibleBook,
    targetChapter: number,
    options?: { autoplayIfOpen?: boolean },
  ) => {
    if (options?.autoplayIfOpen && isAudioOpen) {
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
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

      <PassageCard
        passageKey={`bible:${book.bookId}:${chapter}`}
        loadingLabel={`${book.name} ${chapter}`}
        passageData={chapterData}
        loading={loadingChapter}
        errorCode={errorCode}
        readingSettings={readingSettings}
        passageContainerRef={passageContainerRef}
        onMouseMove={handlePassageMouseMove}
        onMouseLeave={clearHoverHighlight}
        onClick={handlePassageClick}
        onRetry={() => {
          void refetchChapter()
        }}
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

      <VerseContextMenu
        selectedVerse={selectedVerse}
        savingQuote={savingQuote}
        addedFeedback={addedFeedback}
        errorMessage={saveError}
        hasFloatingNav={false}
        onAddToReflection={() => void addSelectedVerseToReflection()}
        onClearSelection={clearSelection}
      />
    </div>
  )
}

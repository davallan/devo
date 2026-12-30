import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { BookMarked, Settings } from 'lucide-react'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { ReflectionCalendarDialog } from '@/components/shared/ReflectionCalendarDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useActiveDate } from '@/contexts/active-date-context'
import { useAuth } from '@/contexts/auth-context'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { useToast } from '@/contexts/toast-context'
import { DevotionalCard, type DevotionalTime } from '@/features/bible/components/DevotionalCard'
import { PassageBookmarkControl } from '@/features/bible/components/PassageBookmarkControl'
import { PassageCard } from '@/features/bible/components/PassageCard'
import { PassageFooterAction } from '@/features/bible/components/PassageFooterAction'
import { ReadingWatermark } from '@/features/bible/components/ReadingWatermark'
import { PassageSelector } from '@/features/bible/components/PassageSelector'
import {
  VerseContextMenu,
  type VerseBookmarkControl,
  type VerseHighlightControl,
} from '@/features/bible/components/VerseContextMenu'
import {
  type ChapterRef,
  getCustomPlanStatus,
  getDailyReading,
} from '@/features/bible/data/readingPlan'
import { useBibleGraph, useTheographicChapter } from '@/features/bible/hooks/useBibleGraph'
import { useBookmarks } from '@/features/bible/hooks/useBookmarks'
import {
  bsbPassageQueryKey,
  rebuildDayReadingsCache,
  usePassageQuery,
} from '@/features/bible/hooks/useDayReadings'
import { useHighlights } from '@/features/bible/hooks/useHighlights'
import { useReadingProgress } from '@/features/bible/hooks/useReadingProgress'
import { useHighlightedFootnote } from '@/features/bible/hooks/useHighlightedFootnote'
import { useSpurgeonDevotional } from '@/features/bible/hooks/useSpurgeonDevotional'
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import {
  makeBibleHighlightKey,
  resolveBibleSelectionHighlightSummary,
} from '@/features/bible/lib/highlights'
import { getEntitiesForVerses } from '@/features/bible/lib/theographicApi'
import { saveVerseImageDraft } from '@/features/bible/lib/verseImageConfig'
import { saveNewPrayerDraft } from '@/features/prayers/lib/prayerDraft'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { useIdleWakeLock } from '@/hooks/useWakeLock'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { markWelcomeSeen } from '@/lib/welcomeVisit'

export function BibleReaderPage() {
  const search = useSearch({ from: '/read' })
  const navigate = useNavigate({ from: '/read' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const { activeDateKey, setActiveDateKey } = useActiveDate()
  const [calendarOpen, setCalendarOpen] = useState(false)

  const rawDateKey = search.date ?? activeDateKey
  const dateKey = rawDateKey > tomorrowKey ? tomorrowKey : rawDateKey
  const selectedDate = parseDateKey(dateKey)

  useEffect(() => {
    if (search.date) {
      setActiveDateKey(search.date > tomorrowKey ? tomorrowKey : search.date)
    }
  }, [search.date, tomorrowKey, setActiveDateKey])

  const { isPublicMode } = useAuth()
  const { readingSettings } = usePreferences()
  const { showToast } = useToast()
  useIdleWakeLock(true)

  useEffect(() => {
    if (isPublicMode) {
      markWelcomeSeen()
    }
  }, [isPublicMode])
  const {
    isOpen: isAudioOpen,
    passageKey: audioPassageKey,
    isPlaying: isAudioPlaying,
    requestAutoplayForPassage,
  } = usePassageAudio()
  const { completedIds, togglePassage } = useReadingProgress(dateKey)
  const {
    currentEntry: activeReflection,
    loading: loadingReflection,
    recentEntries,
    saveReflection,
  } = useReflections(dateKey)
  const filledDateKeys = useMemo(
    () => (isPublicMode ? new Set<string>() : new Set(recentEntries.map((entry) => entry.dateKey))),
    [isPublicMode, recentEntries],
  )
  const dailyReading = useMemo(
    () =>
      getDailyReading(parseDateKey(dateKey), {
        showOt: readingSettings.showOt,
        showWisdom: readingSettings.showWisdom,
        showNt: readingSettings.showNt,
        customReadingPlan: readingSettings.customReadingPlan,
      }),
    [
      dateKey,
      readingSettings.showOt,
      readingSettings.showWisdom,
      readingSettings.showNt,
      readingSettings.customReadingPlan,
    ],
  )
  const customPlanStatus = useMemo(
    () =>
      readingSettings.customReadingPlan
        ? getCustomPlanStatus(readingSettings.customReadingPlan, parseDateKey(dateKey))
        : null,
    [dateKey, readingSettings.customReadingPlan],
  )
  const passages = useMemo(
    () =>
      readingSettings.showSpurgeonDevotional
        ? [
            ...dailyReading.passages,
            {
              id: 'spurgeon-devotional',
              label: 'Devotional',
              reference: 'Morning & Evening',
            },
          ]
        : dailyReading.passages,
    [dailyReading.passages, readingSettings.showSpurgeonDevotional],
  )
  const queryClient = useQueryClient()

  const currentPassage = passages.find((p) => p.id === search.passage) ?? passages[0]
  const activePassageId = currentPassage?.id ?? 'ot'
  const isBonusDevotional = activePassageId === 'spurgeon-devotional'

  const {
    data: devotionalData,
    isPending: loadingDevotional,
  } = useSpurgeonDevotional(selectedDate, readingSettings.showSpurgeonDevotional)

  const {
    data: passageData = null,
    isPending: loadingPassage,
    error: passageError,
    refetch: refetchPassage,
  } = usePassageQuery(
    dateKey,
    isBonusDevotional ? undefined : currentPassage?.reference,
    isBonusDevotional ? undefined : currentPassage?.chapters,
  )

  const errorCode = passageError
    ? passageError instanceof Error
      ? passageError.message
      : 'UNKNOWN_ERROR'
    : null

  useEffect(() => {
    rebuildDayReadingsCache(queryClient, parseDateKey(dateKey), {
      showOt: readingSettings.showOt,
      showWisdom: readingSettings.showWisdom,
      showNt: readingSettings.showNt,
      customReadingPlan: readingSettings.customReadingPlan,
    })
  }, [
    queryClient,
    dateKey,
    readingSettings.showOt,
    readingSettings.showWisdom,
    readingSettings.showNt,
    readingSettings.customReadingPlan,
  ])

  const { bookmarkKeySet, isBookmarked, toggleBookmark } = useBookmarks()
  const bibleGraph = useBibleGraph()
  const bibleGraphActive = !isPublicMode && bibleGraph.isActive

  const bookmarkedPassageIds = useMemo(() => {
    if (isPublicMode) return undefined
    const ids = new Set<string>()
    for (const p of passages) {
      if (p.chapters?.some((ch) => isBookmarked(ch.bookId, ch.chapter))) {
        ids.add(p.id)
      }
    }
    return ids
  }, [isPublicMode, passages, isBookmarked])

  const activePassageChapters: readonly ChapterRef[] = useMemo(() => {
    if (isBonusDevotional) return []
    if (currentPassage?.chapters && currentPassage.chapters.length > 0) {
      return currentPassage.chapters
    }
    return (
      passageData?.chapters.map((ch) => ({
        book: ch.bookName,
        bookId: ch.bookId,
        chapter: ch.chapterNumber,
      })) ?? []
    )
  }, [isBonusDevotional, currentPassage, passageData])

  const handleToggleChapterBookmark = async (ch: ChapterRef) => {
    const refLabel = `${ch.book} ${ch.chapter}`
    const added = await toggleBookmark(ch.bookId, ch.chapter)
    showToast({
      message: added ? `Bookmarked ${refLabel}` : `Removed bookmark ${refLabel}`,
    })
  }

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

  const [devotionalTime, setDevotionalTime] = useState<DevotionalTime>(() =>
    new Date().getHours() >= 12 ? 'pm' : 'am',
  )

  const {
    passageContainerRef,
    selectedVerse,
    savingQuote,
    saveError,
    clearHoverHighlight,
    handlePassageMouseMove,
    handlePassageClick,
    selectVerseRange,
    addSelectedVerseToReflection,
    copySelectedVerse,
    shareSelectedVerse,
    createPrayerFromSelectedVerse,
    clearSelection,
  } = useVerseSelection({
    passageRef: currentPassage
      ? isBonusDevotional
        ? `${dateKey}:${currentPassage.id}:${devotionalTime}`
        : `${dateKey}:${currentPassage.reference}`
      : undefined,
    onAddQuote: async (quote) => {
      if (loadingReflection) {
        throw new Error('Reflections are still loading. Please try again.')
      }
      const existing = (activeReflection?.body ?? '').trim()
      const nextBody = existing ? `${existing}\n\n${quote}` : quote
      await saveReflection(dateKey, activeReflection?.title ?? '', nextBody)
    },
    onCreatePrayer: ({ quote, reference }) => {
      saveNewPrayerDraft({ title: reference, body: `${quote}\n\n` })
      void navigate({ to: '/pray/new', search: { from: 'verse' } })
    },
  })

  const activePassageData = !isBonusDevotional ? passageData : null

  const { highlightedFootnoteId, highlightFootnote } = useHighlightedFootnote({
    passageData: activePassageData,
    selectedVerse,
    selectVerseRange,
  })

  const highlightControl: VerseHighlightControl | null = useMemo(() => {
    if (isPublicMode || !selectedVerse || selectedVerse.book === 'devo') return null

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
          // Ensure newly created/matched tag is applied rather than toggled off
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
    if (isPublicMode || !selectedVerse || selectedVerse.book === 'devo') return null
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

  const selectedFirstVerse = selectedVerse?.items[0]
  const { data: selectedChapterGraph = null } = useTheographicChapter(
    selectedFirstVerse?.bookId ?? '',
    selectedFirstVerse?.chapter ?? 0,
    bibleGraphActive && Boolean(selectedFirstVerse?.bookId && selectedFirstVerse?.chapter),
  )

  const selectedVerseEntities = useMemo(() => {
    if (!bibleGraphActive || !selectedVerse || !selectedChapterGraph || !selectedFirstVerse) {
      return undefined
    }
    const verses = selectedVerse.items
      .filter(
        (item) =>
          item.bookId === selectedFirstVerse.bookId && item.chapter === selectedFirstVerse.chapter,
      )
      .map((item) => item.verse)
    return getEntitiesForVerses(selectedChapterGraph, verses)
  }, [bibleGraphActive, selectedVerse, selectedChapterGraph, selectedFirstVerse])

  const setDateSearch = (nextDateKey: string | undefined) => {
    const resolved = nextDateKey ?? todayKey
    setActiveDateKey(resolved)
    void navigate({
      search: (prev) => ({
        ...prev,
        date: nextDateKey && nextDateKey !== todayKey ? nextDateKey : undefined,
      }),
    })
  }

  const selectPassage = (id: string) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        passage: id,
      }),
      replace: true,
    })
  }

  const isCurrentDone = !isPublicMode && Boolean(currentPassage && completedIds.includes(currentPassage.id))
  const currentIndex = passages.findIndex((p) => p.id === currentPassage?.id)
  const prevPassage = currentIndex > 0 ? passages[currentIndex - 1] : null
  const isLastPassage = currentIndex === passages.length - 1
  const nextSequential =
    currentIndex >= 0 && !isLastPassage ? passages[currentIndex + 1] : null
  const firstRemainingUnread = isPublicMode
    ? null
    : (passages.find(
        (p) => p.id !== currentPassage?.id && !completedIds.includes(p.id),
      ) ?? null)
  const isLastUnread = !isPublicMode && !isCurrentDone && firstRemainingUnread === null
  const nextPassage = isPublicMode
    ? nextSequential
    : isLastUnread
      ? null
      : nextSequential && !completedIds.includes(nextSequential.id)
        ? nextSequential
        : firstRemainingUnread ?? nextSequential

  const handleGoToPrevPassage = () => {
    if (!prevPassage) return
    hapticTap()
    if (
      isAudioOpen &&
      audioPassageKey === `${dateKey}:${activePassageId}` &&
      isAudioPlaying &&
      prevPassage.chapters &&
      prevPassage.chapters.length > 0
    ) {
      const prevKey = `${dateKey}:${prevPassage.id}`
      const cached = queryClient.getQueryData<BsbPassageResult>(
        bsbPassageQueryKey(dateKey, prevPassage.reference),
      )
      requestAutoplayForPassage(prevKey, cached)
    }
    selectPassage(prevPassage.id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleGoToNextPassage = () => {
    hapticSuccess()
    if (!isPublicMode && currentPassage && !isCurrentDone) {
      void togglePassage(currentPassage.id)
    }
    if (nextPassage) {
      if (
        isAudioOpen &&
        audioPassageKey === `${dateKey}:${activePassageId}` &&
        isAudioPlaying &&
        nextPassage.chapters &&
        nextPassage.chapters.length > 0
      ) {
        const nextKey = `${dateKey}:${nextPassage.id}`
        const cached = queryClient.getQueryData<BsbPassageResult>(
          bsbPassageQueryKey(dateKey, nextPassage.reference),
        )
        requestAutoplayForPassage(nextKey, cached)
      }
      selectPassage(nextPassage.id)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const dateHeading =
    dateKey === yesterdayKey
      ? "Yesterday's Reading"
      : dateKey === tomorrowKey
        ? "Tomorrow's Reading"
        : dateKey === todayKey
          ? "Today's Reading"
          : 'Reading'

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev
        canGoNext={dateKey < tomorrowKey}
        showJumpToToday={dateKey < yesterdayKey}
        onJumpToToday={() => setDateSearch(todayKey)}
        onOpenCalendar={() => setCalendarOpen(true)}
        subtitle={formatDisplayDate(selectedDate)}
        onShiftDay={(delta) => {
          if (delta < 0) {
            setDateSearch(shiftDateKey(dateKey, -1))
          } else {
            const next = shiftDateKey(dateKey, 1)
            setDateSearch(next > tomorrowKey ? tomorrowKey : next)
          }
        }}
      />

      {passages.length > 0 && (
        <PassageSelector
          passages={passages}
          activePassageId={activePassageId}
          completedIds={completedIds}
          bookmarkedPassageIds={bookmarkedPassageIds}
          showCompletion={!isPublicMode}
          onSelectPassage={selectPassage}
          onTogglePassage={(id) => void togglePassage(id)}
        />
      )}

      {passages.length === 0 ? (
        <Card>
          <CardContent className="space-y-4 py-10 text-center">
            <div className="space-y-1">
              <h2 className="font-serif text-lg font-semibold">
                {customPlanStatus?.state === 'completed'
                  ? `Finished ${customPlanStatus.book.name}`
                  : customPlanStatus?.state === 'upcoming'
                    ? `${customPlanStatus.book.name} starts later`
                    : 'No reading scheduled'}
              </h2>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                {customPlanStatus?.state === 'completed'
                  ? `You have reached the end of your chapter-by-chapter plan for ${customPlanStatus.book.name}. Choose a new book or enable another daily reading in Settings.`
                  : customPlanStatus?.state === 'upcoming'
                    ? `Your custom ${customPlanStatus.book.name} plan begins after this date.`
                    : 'Enable a daily reading track or add a custom book plan in Settings.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!isPublicMode && (
                <Button asChild size="sm">
                  <Link to="/settings">
                    <Settings className="h-3.5 w-3.5" />
                    <span>Reading Plan Settings</span>
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm">
                <Link to="/bible">
                  <BookMarked className="h-3.5 w-3.5" />
                  <span>Open Bible</span>
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : isBonusDevotional ? (
        <DevotionalCard
          dateKey={dateKey}
          devotional={devotionalData}
          loading={loadingDevotional}
          isCurrentDone={isCurrentDone}
          prevPassage={prevPassage}
          nextPassage={nextPassage}
          readingSettings={readingSettings}
          selectable={!isPublicMode}
          isPublicMode={isPublicMode}
          timeOfDay={devotionalTime}
          onTimeOfDayChange={setDevotionalTime}
          passageContainerRef={passageContainerRef}
          onMouseMove={handlePassageMouseMove}
          onMouseLeave={clearHoverHighlight}
          onClick={handlePassageClick}
          onPrevPassage={handleGoToPrevPassage}
          onNextPassage={handleGoToNextPassage}
          onCompleteToday={() => {
            if (currentPassage && !isCurrentDone) {
              hapticSuccess()
              void togglePassage(currentPassage.id)
            }
          }}
        />
      ) : (
        <PassageCard
          passageKey={`${dateKey}:${activePassageId}`}
          loadingLabel={currentPassage?.reference ?? 'passage'}
          passageData={passageData}
          loading={loadingPassage}
          errorCode={errorCode}
          readingSettings={readingSettings}
          selectable={!isPublicMode}
          highlightedVerses={isPublicMode ? undefined : highlightedVerseSet}
          bookmarkedVerses={isPublicMode ? undefined : bookmarkKeySet}
          onFootnoteClick={highlightFootnote}
          passageContainerRef={passageContainerRef}
          onMouseMove={handlePassageMouseMove}
          onMouseLeave={clearHoverHighlight}
          onClick={handlePassageClick}
          onRetry={() => {
            void refetchPassage()
            rebuildDayReadingsCache(queryClient, parseDateKey(dateKey), {
              showOt: readingSettings.showOt,
              showWisdom: readingSettings.showWisdom,
              showNt: readingSettings.showNt,
              customReadingPlan: readingSettings.customReadingPlan,
            })
          }}
          headerActions={
            !isPublicMode && activePassageChapters.length > 0 ? (
              <PassageBookmarkControl
                chapters={activePassageChapters}
                isBookmarked={(bookId, chapter) => isBookmarked(bookId, chapter)}
                onToggleChapter={handleToggleChapterBookmark}
              />
            ) : undefined
          }
          footer={
            <PassageFooterAction
              dateKey={dateKey}
              prevPassage={prevPassage}
              nextPassage={nextPassage}
              isCurrentDone={isCurrentDone}
              isPublicMode={isPublicMode}
              onPrevPassage={handleGoToPrevPassage}
              onNextPassage={handleGoToNextPassage}
              onCompleteToday={() => {
                if (!isPublicMode && currentPassage && !isCurrentDone) {
                  hapticSuccess()
                  void togglePassage(currentPassage.id)
                }
              }}
            />
          }
        />
      )}

      <ReadingWatermark />

      <VerseContextMenu
        selectedVerse={selectedVerse}
        passageData={activePassageData}
        highlightedFootnoteId={highlightedFootnoteId}
        savingQuote={savingQuote}
        errorMessage={saveError}
        highlightControl={highlightControl}
        bookmarkControl={bookmarkControl}
        verseEntities={selectedVerseEntities}
        onSelectEntity={
          bibleGraphActive
            ? (entity) => {
                clearSelection()
                if (entity.type === 'events') {
                  void navigate({
                    to: '/bible/timeline',
                    search: { event: entity.id },
                  })
                } else {
                  void navigate({
                    to: '/bible/graph/$type/$id',
                    params: { type: entity.type, id: entity.id },
                  })
                  window.scrollTo({ top: 0 })
                }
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
                void navigate({ to: '/bible/verse-image' })
              }
            : undefined
        }
        onAddToReflection={isPublicMode ? undefined : () => void addSelectedVerseToReflection()}
        onCreatePrayer={isPublicMode ? undefined : () => void createPrayerFromSelectedVerse()}
        onClearSelection={clearSelection}
      />

      <ReflectionCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        selectedDateKey={dateKey}
        todayKey={todayKey}
        maxDateKey={tomorrowKey}
        filledDateKeys={filledDateKeys}
        showReflectionIndicators={!isPublicMode}
        onSelectDate={(nextDateKey) => setDateSearch(nextDateKey)}
      />
    </div>
  )
}

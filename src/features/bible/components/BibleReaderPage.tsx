import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { usePreferences } from '@/contexts/preferences-context'
import { PassageCard } from '@/features/bible/components/PassageCard'
import { PassageSelector } from '@/features/bible/components/PassageSelector'
import { VerseContextMenu } from '@/features/bible/components/VerseContextMenu'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { rebuildDayReadingsCache, usePassageQuery } from '@/features/bible/hooks/useDayReadings'
import { useReadingProgress } from '@/features/bible/hooks/useReadingProgress'
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticSuccess } from '@/lib/haptics'

export function BibleReaderPage() {
  const search = useSearch({ from: '/read' })
  const navigate = useNavigate({ from: '/read' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const rawDateKey = search.date ?? todayKey
  const dateKey =
    rawDateKey < yesterdayKey
      ? yesterdayKey
      : rawDateKey > tomorrowKey
        ? tomorrowKey
        : rawDateKey
  const selectedDate = parseDateKey(dateKey)

  const { planId, readingSettings } = usePreferences()
  const { completedIds, togglePassage } = useReadingProgress(dateKey)
  const { currentEntry: todayReflection, saveReflection } = useReflections(todayKey)
  const dailyReading = getDailyReading(selectedDate, planId)
  const queryClient = useQueryClient()

  const currentPassage =
    dailyReading.passages.find((p) => p.id === search.passage) ?? dailyReading.passages[0]
  const activePassageId = currentPassage?.id ?? 'ot'

  const {
    data: passageData = null,
    isPending: loadingPassage,
    error: passageError,
    refetch: refetchPassage,
  } = usePassageQuery(dateKey, currentPassage?.reference)

  const errorCode = passageError
    ? passageError instanceof Error
      ? passageError.message
      : 'UNKNOWN_ERROR'
    : null

  useEffect(() => {
    rebuildDayReadingsCache(queryClient, parseDateKey(dateKey), planId)
  }, [queryClient, dateKey, planId])

  const {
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
    dismissVerseMenu,
    cancelRangeSelection,
  } = useVerseSelection({
    passageRef: currentPassage?.reference,
    canonical: passageData?.canonical,
    onAddQuote: async (quote) => {
      const existing = (todayReflection?.body || todayReflection?.title || '').trim()
      const nextBody = existing ? `${existing}\n\n${quote}` : quote
      await saveReflection(todayKey, todayReflection?.title ?? '', nextBody)
    },
  })

  const setDateSearch = (nextDateKey: string | undefined) => {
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

  const isCurrentDone = currentPassage ? completedIds.includes(currentPassage.id) : false
  const currentIndex = dailyReading.passages.findIndex((p) => p.id === currentPassage?.id)
  const isLastPassage = currentIndex === dailyReading.passages.length - 1
  const nextSequential =
    currentIndex >= 0 && !isLastPassage ? dailyReading.passages[currentIndex + 1] : null
  const firstRemainingUnread =
    dailyReading.passages.find(
      (p) => p.id !== currentPassage?.id && !completedIds.includes(p.id),
    ) ?? null
  const isLastUnread = !isCurrentDone && firstRemainingUnread === null
  const nextPassage = isLastUnread
    ? null
    : nextSequential && !completedIds.includes(nextSequential.id)
      ? nextSequential
      : firstRemainingUnread ?? nextSequential

  const handleGoToNextPassage = () => {
    hapticSuccess()
    if (currentPassage && !isCurrentDone) {
      void togglePassage(currentPassage.id)
    }
    if (nextPassage) {
      selectPassage(nextPassage.id)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const dateHeading =
    dateKey === yesterdayKey
      ? "Yesterday's Reading"
      : dateKey === tomorrowKey
        ? "Tomorrow's Reading"
        : "Today's Reading"

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev={dateKey > yesterdayKey}
        canGoNext={dateKey < tomorrowKey}
        subtitle={formatDisplayDate(selectedDate)}
        onShiftDay={(delta) => setDateSearch(shiftDateKey(dateKey, delta))}
      />

      <PassageSelector
        passages={dailyReading.passages}
        activePassageId={activePassageId}
        completedIds={completedIds}
        onSelectPassage={selectPassage}
        onTogglePassage={(id) => void togglePassage(id)}
      />

      <PassageCard
        currentPassage={currentPassage}
        passageData={passageData}
        loading={loadingPassage}
        errorCode={errorCode}
        isCurrentDone={isCurrentDone}
        nextPassage={nextPassage}
        readingSettings={readingSettings}
        passageContainerRef={passageContainerRef}
        onMouseMove={handlePassageMouseMove}
        onMouseLeave={clearHoverHighlight}
        onClick={handlePassageClick}
        onApiKeySaved={() => {
          rebuildDayReadingsCache(queryClient, parseDateKey(dateKey), planId)
        }}
        onRetry={() => {
          void refetchPassage()
          rebuildDayReadingsCache(queryClient, parseDateKey(dateKey), planId)
        }}
        onNextPassage={handleGoToNextPassage}
        onCompleteToday={() => {
          if (currentPassage && !isCurrentDone) {
            hapticSuccess()
            void togglePassage(currentPassage.id)
          }
        }}
      />

      <VerseContextMenu
        verseMenu={verseMenu}
        verseMenuRef={verseMenuRef}
        rangeAnchor={rangeAnchor}
        savingQuote={savingQuote}
        addedFeedback={addedFeedback}
        onDismissMenu={dismissVerseMenu}
        onAddToReflection={() => void addSelectedVerseToReflection()}
        onStartRangeSelection={startRangeSelection}
        onCancelRange={cancelRangeSelection}
      />
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { ReflectionCalendarDialog } from '@/components/shared/ReflectionCalendarDialog'
import { useActiveDate } from '@/contexts/active-date-context'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { DevotionalCard, type DevotionalTime } from '@/features/bible/components/DevotionalCard'
import { PassageCard } from '@/features/bible/components/PassageCard'
import { PassageFooterAction } from '@/features/bible/components/PassageFooterAction'
import { ReadingWatermark } from '@/features/bible/components/ReadingWatermark'
import { PassageSelector } from '@/features/bible/components/PassageSelector'
import { VerseContextMenu } from '@/features/bible/components/VerseContextMenu'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import {
  bsbPassageQueryKey,
  rebuildDayReadingsCache,
  usePassageQuery,
} from '@/features/bible/hooks/useDayReadings'
import { useReadingProgress } from '@/features/bible/hooks/useReadingProgress'
import { useSpurgeonDevotional } from '@/features/bible/hooks/useSpurgeonDevotional'
import { useVerseSelection } from '@/features/bible/hooks/useVerseSelection'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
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

  const { readingSettings } = usePreferences()
  const {
    isOpen: isAudioOpen,
    passageKey: audioPassageKey,
    isPlaying: isAudioPlaying,
    requestAutoplayForPassage,
    registerAmbientAdvance,
  } = usePassageAudio()
  const { completedIds, togglePassage } = useReadingProgress(dateKey)
  const {
    currentEntry: activeReflection,
    loading: loadingReflection,
    recentEntries,
    saveReflection,
  } = useReflections(dateKey)
  const filledDateKeys = useMemo(
    () => new Set(recentEntries.map((entry) => entry.dateKey)),
    [recentEntries],
  )
  const dailyReading = useMemo(
    () =>
      getDailyReading(parseDateKey(dateKey), {
        showOt: readingSettings.showOt,
        showWisdom: readingSettings.showWisdom,
        showNt: readingSettings.showNt,
      }),
    [dateKey, readingSettings.showOt, readingSettings.showWisdom, readingSettings.showNt],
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
    })
  }, [
    queryClient,
    dateKey,
    readingSettings.showOt,
    readingSettings.showWisdom,
    readingSettings.showNt,
  ])

  const [devotionalTime, setDevotionalTime] = useState<DevotionalTime>(() =>
    new Date().getHours() >= 12 ? 'pm' : 'am',
  )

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
  })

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

  const isCurrentDone = currentPassage ? completedIds.includes(currentPassage.id) : false
  const currentIndex = passages.findIndex((p) => p.id === currentPassage?.id)
  const isLastPassage = currentIndex === passages.length - 1
  const nextSequential =
    currentIndex >= 0 && !isLastPassage ? passages[currentIndex + 1] : null
  const firstRemainingUnread =
    passages.find(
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

  useEffect(() => {
    return registerAmbientAdvance((endedPassageKey) => {
      const separatorIdx = endedPassageKey.indexOf(':')
      if (separatorIdx === -1) return false
      const endedDateKey = endedPassageKey.slice(0, separatorIdx)
      const endedPassageId = endedPassageKey.slice(separatorIdx + 1)
      if (endedDateKey !== dateKey) return false

      const biblePassages = dailyReading.passages
      const endedIndex = biblePassages.findIndex((p) => p.id === endedPassageId)
      if (endedIndex === -1) return false

      if (!completedIds.includes(endedPassageId)) {
        void togglePassage(endedPassageId)
      }

      const nextUnreadBiblePassage =
        biblePassages
          .slice(endedIndex + 1)
          .find((p) => !completedIds.includes(p.id)) ??
        biblePassages.find(
          (p) => p.id !== endedPassageId && !completedIds.includes(p.id),
        ) ??
        null

      if (!nextUnreadBiblePassage) return false

      const nextKey = `${dateKey}:${nextUnreadBiblePassage.id}`
      const cached = queryClient.getQueryData<BsbPassageResult>(
        bsbPassageQueryKey(dateKey, nextUnreadBiblePassage.reference),
      )
      requestAutoplayForPassage(nextKey, cached)
      void navigate({
        search: (prev) => ({
          ...prev,
          passage: nextUnreadBiblePassage.id,
        }),
        replace: true,
      })
      return true
    })
  }, [
    registerAmbientAdvance,
    dateKey,
    dailyReading.passages,
    completedIds,
    togglePassage,
    queryClient,
    requestAutoplayForPassage,
    navigate,
  ])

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
            if (dateKey > yesterdayKey) {
              setDateSearch(shiftDateKey(dateKey, -1))
            } else {
              setCalendarOpen(true)
            }
          } else {
            const next = shiftDateKey(dateKey, 1)
            setDateSearch(next > tomorrowKey ? tomorrowKey : next)
          }
        }}
      />

      <PassageSelector
        passages={passages}
        activePassageId={activePassageId}
        completedIds={completedIds}
        onSelectPassage={selectPassage}
        onTogglePassage={(id) => void togglePassage(id)}
      />

      {isBonusDevotional ? (
        <DevotionalCard
          dateKey={dateKey}
          devotional={devotionalData}
          loading={loadingDevotional}
          isCurrentDone={isCurrentDone}
          nextPassage={nextPassage}
          readingSettings={readingSettings}
          timeOfDay={devotionalTime}
          onTimeOfDayChange={setDevotionalTime}
          passageContainerRef={passageContainerRef}
          onMouseMove={handlePassageMouseMove}
          onMouseLeave={clearHoverHighlight}
          onClick={handlePassageClick}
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
            })
          }}
          footer={
            <PassageFooterAction
              dateKey={dateKey}
              nextPassage={nextPassage}
              isCurrentDone={isCurrentDone}
              onNextPassage={handleGoToNextPassage}
              onCompleteToday={() => {
                if (currentPassage && !isCurrentDone) {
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
        savingQuote={savingQuote}
        addedFeedback={addedFeedback}
        errorMessage={saveError}
        onAddToReflection={() => void addSelectedVerseToReflection()}
        onClearSelection={clearSelection}
      />

      <ReflectionCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        selectedDateKey={dateKey}
        todayKey={todayKey}
        filledDateKeys={filledDateKeys}
        onSelectDate={(nextDateKey) => setDateSearch(nextDateKey)}
      />
    </div>
  )
}

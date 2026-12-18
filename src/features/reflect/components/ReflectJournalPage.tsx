import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { NotebookPen } from 'lucide-react'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { ReflectionCalendarDialog } from '@/components/shared/ReflectionCalendarDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useActiveDate } from '@/contexts/active-date-context'
import {
  formatDefaultReflectionTitle,
  useReflections,
} from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, formatShortDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

export function ReflectJournalPage() {
  const search = useSearch({ from: '/reflect/' })
  const navigate = useNavigate({ from: '/reflect/' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const { setActiveDateKey } = useActiveDate()
  const [calendarOpen, setCalendarOpen] = useState(false)

  const rawDateKey = search.date ?? todayKey
  const dateKey = rawDateKey > tomorrowKey ? tomorrowKey : rawDateKey

  useEffect(() => {
    setActiveDateKey(dateKey)
  }, [dateKey, setActiveDateKey])

  const { currentEntry, recentEntries, loading, syncError } = useReflections(dateKey)
  const defaultTitle = formatDefaultReflectionTitle(dateKey)
  const rawTitle = currentEntry?.title.trim() ?? ''
  const hasCustomTitle = Boolean(rawTitle && rawTitle !== defaultTitle)
  const entryTitle = rawTitle || defaultTitle
  const shortDate = formatShortDate(parseDateKey(dateKey).getTime())
  const entryBody = currentEntry?.body.trim() ?? ''
  const hasEntry = Boolean(currentEntry && (rawTitle || entryBody))

  const filledDateKeys = useMemo(
    () => new Set(recentEntries.map((entry) => entry.dateKey)),
    [recentEntries],
  )

  const dateHeading =
    dateKey === yesterdayKey
      ? "Yesterday's Reflection"
      : dateKey === todayKey
        ? "Today's Reflection"
        : dateKey === tomorrowKey
          ? "Tomorrow's Reflection"
          : 'Reflection'

  const selectDate = (nextDateKey: string) => {
    setActiveDateKey(nextDateKey)
    void navigate({
      search: {
        date: nextDateKey !== todayKey ? nextDateKey : undefined,
      },
    })
  }

  const editSearch = { date: dateKey }

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev
        canGoNext={dateKey < tomorrowKey}
        showJumpToToday={dateKey < yesterdayKey}
        onJumpToToday={() => selectDate(todayKey)}
        onOpenCalendar={() => setCalendarOpen(true)}
        subtitle={formatDisplayDate(parseDateKey(dateKey))}
        onShiftDay={(delta) => {
          if (delta < 0) {
            if (dateKey > yesterdayKey) {
              selectDate(shiftDateKey(dateKey, -1))
            } else {
              setCalendarOpen(true)
            }
          } else {
            const next = shiftDateKey(dateKey, 1)
            selectDate(next > tomorrowKey ? tomorrowKey : next)
          }
        }}
      />

      <Card>
        <CardContent className="p-4 sm:p-5">
          {loading ? (
            <LoadingSpinner />
          ) : syncError ? (
            <p role="alert" className="py-6 text-center text-sm text-destructive">
              {syncError}
            </p>
          ) : hasEntry ? (
            <Link
              to="/reflect/edit"
              search={editSearch}
              aria-label="Edit reflection"
              onClick={() => hapticTap()}
              className="block -m-2 space-y-3 rounded-lg p-2 transition-colors hover:bg-accent/30"
            >
              <div className="min-w-0 space-y-1 border-b pb-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                  {hasCustomTitle ? shortDate : 'Reflection'}
                </p>
                <h2 className="font-serif text-xl font-medium leading-snug text-foreground">
                  {entryTitle}
                </h2>
              </div>
              {entryBody && (
                <MarkdownContent
                  disableLinks
                  className="font-reading text-sm leading-relaxed text-muted-foreground"
                >
                  {entryBody}
                </MarkdownContent>
              )}
            </Link>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                {dateKey === todayKey
                  ? 'What stood out in today’s reading?'
                  : 'No reflection written for this day.'}
              </p>
              <Button asChild onClick={() => hapticTap()}>
                <Link to="/reflect/edit" search={editSearch}>
                  <NotebookPen className="h-4 w-4" />
                  Write Reflection
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <ReflectionCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        selectedDateKey={dateKey}
        todayKey={todayKey}
        filledDateKeys={filledDateKeys}
        onSelectDate={selectDate}
      />
    </div>
  )
}

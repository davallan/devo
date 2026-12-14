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
import { formatReflectionBody, useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

export function ReflectJournalPage() {
  const search = useSearch({ from: '/reflect/' })
  const navigate = useNavigate({ from: '/reflect/' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const { activeDateKey, setActiveDateKey } = useActiveDate()
  const [calendarOpen, setCalendarOpen] = useState(false)

  const rawDateKey = search.date ?? activeDateKey
  const dateKey = rawDateKey > tomorrowKey ? tomorrowKey : rawDateKey

  useEffect(() => {
    if (search.date) {
      setActiveDateKey(search.date > tomorrowKey ? tomorrowKey : search.date)
    }
  }, [search.date, tomorrowKey, setActiveDateKey])

  const { currentEntry, recentEntries, loading, syncError } = useReflections(dateKey)
  const existingBody = formatReflectionBody(currentEntry)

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

  const editSearch = { date: dateKey === todayKey ? undefined : dateKey }

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev
        canGoNext={dateKey < todayKey}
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
            selectDate(next > todayKey ? todayKey : next)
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
          ) : existingBody ? (
            <Link
              to="/reflect/edit"
              search={editSearch}
              aria-label="Edit reflection"
              onClick={() => hapticTap()}
              className="block -m-2 rounded-lg p-2 transition-colors hover:bg-accent/30"
            >
              <MarkdownContent disableLinks className="font-reading text-base text-foreground/90">
                {existingBody}
              </MarkdownContent>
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

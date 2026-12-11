import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { NotebookPen } from 'lucide-react'
import { DateNavigator } from '@/components/shared/DateNavigator'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { MarkdownContent } from '@/components/shared/MarkdownContent'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { useReflections } from '@/features/reflect/hooks/useReflections'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export function ReflectJournalPage() {
  const search = useSearch({ from: '/reflect/' })
  const navigate = useNavigate({ from: '/reflect/' })
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const dateKey = search.date ?? todayKey

  const { readingSettings } = usePreferences()
  const { currentEntry, recentEntries, loading } = useReflections(dateKey)
  const existingBody = currentEntry ? currentEntry.body || currentEntry.title : ''

  const dateHeading =
    dateKey === yesterdayKey
      ? "Yesterday's Reflection"
      : dateKey === todayKey
        ? "Today's Reflection"
        : dateKey === tomorrowKey
          ? "Tomorrow's Reflection"
          : 'Reflection'

  const prevTarget = recentEntries.find((entry) => entry.dateKey < dateKey)?.dateKey ?? null
  const nextEntryKey =
    [...recentEntries].reverse().find((entry) => entry.dateKey > dateKey)?.dateKey ?? null
  const nextTarget =
    nextEntryKey && nextEntryKey <= todayKey
      ? nextEntryKey
      : dateKey < todayKey
        ? todayKey
        : nextEntryKey

  const setDateSearch = (nextDateKey: string | undefined) => {
    void navigate({
      search: {
        date: nextDateKey && nextDateKey !== todayKey ? nextDateKey : undefined,
      },
    })
  }

  const editSearch = { date: dateKey === todayKey ? undefined : dateKey }

  return (
    <div className="space-y-4">
      <DateNavigator
        dateKey={dateKey}
        title={dateHeading}
        canGoPrev={prevTarget !== null}
        canGoNext={nextTarget !== null}
        subtitle={formatDisplayDate(parseDateKey(dateKey))}
        onShiftDay={(delta) => {
          const target = delta < 0 ? prevTarget : nextTarget
          if (target) setDateSearch(target)
        }}
      />

      <Card>
        <CardContent className="p-4 sm:p-5">
          {loading ? (
            <LoadingSpinner />
          ) : existingBody ? (
            <Link
              to="/reflect/edit"
              search={editSearch}
              onClick={() => hapticTap()}
              className="block -m-2 rounded-lg p-2 transition-colors hover:bg-accent/30"
            >
              <MarkdownContent
                className={cn(
                  'font-reading text-foreground/90',
                  `esv-font-${readingSettings.fontFamily}`,
                  `esv-size-${readingSettings.fontSize}`,
                  `esv-spacing-${readingSettings.lineSpacing}`,
                )}
              >
                {existingBody}
              </MarkdownContent>
            </Link>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                What stood out in today’s reading?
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
    </div>
  )
}

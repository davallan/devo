import { useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowRight, BookOpen } from 'lucide-react'
import { ListRowsSkeleton } from '@/components/shared/ContentSkeleton'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePreferences } from '@/contexts/preferences-context'
import { SearchScopePicker } from '@/features/bible/components/SearchScopePicker'
import {
  getBibleBook,
  parseBibleReferenceQuery,
  type Testament,
} from '@/features/bible/data/bibleBooks'
import { useBibleHistoryList } from '@/features/bible/hooks/useBibleHistory'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey, shiftDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

function formatDayLabel(dateKey: string, todayKey: string, yesterdayKey: string): string {
  if (dateKey === todayKey) return 'Today'
  if (dateKey === yesterdayKey) return 'Yesterday'
  return formatDisplayDate(parseDateKey(dateKey))
}

export function BibleHistoryPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const todayKey = useTodayDateKey()
  const yesterdayKey = shiftDateKey(todayKey, -1)
  const { biblePosition } = usePreferences()
  const { days, loading, error } = useBibleHistoryList()
  const [searchQuery, setSearchQuery] = useState('')
  const [scope, setScope] = useState<{ testament?: Testament; book?: string }>({})

  const currentBook = getBibleBook(biblePosition.bookId)
  const scopedBook = getBibleBook(scope.book)
  const hasActiveFilters = Boolean(searchQuery.trim() || scope.testament || scopedBook)

  const filteredDays = useMemo(() => {
    const trimmed = searchQuery.trim()
    const lower = trimmed.toLowerCase()
    const parsedRef = trimmed ? parseBibleReferenceQuery(trimmed) : null

    return days
      .map(({ dateKey, visits }) => ({
        dateKey,
        visits: visits.filter((visit) => {
          const visitBook = getBibleBook(visit.bookId)
          if (scopedBook && visit.bookId !== scopedBook.bookId) return false
          if (!scopedBook && scope.testament && visitBook?.testament !== scope.testament) {
            return false
          }
          if (!lower) return true
          if (
            parsedRef &&
            visit.bookId === parsedRef.book.bookId &&
            visit.chapter === parsedRef.chapter
          ) {
            return true
          }
          return (
            `${visit.bookName} ${visit.chapter}`.toLowerCase().includes(lower) ||
            visit.bookId.toLowerCase().includes(lower)
          )
        }),
      }))
      .filter((day) => day.visits.length > 0)
  }, [days, searchQuery, scopedBook, scope.testament])

  const filteredVisitCount = useMemo(
    () => filteredDays.reduce((sum, day) => sum + day.visits.length, 0),
    [filteredDays],
  )

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible/browse' })
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reading History"
        subtitle="Passages visited over the past year"
        onBack={handleBack}
        backLabel={canGoBack ? 'Back' : 'Back to books'}
      />

      {loading ? (
        <ListRowsSkeleton rows={5} showBody={false} label="Loading history…" />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : days.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <BookOpen className="h-6 w-6 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No passages visited yet</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Chapters you open in the Bible Reader will appear here by day.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" onClick={() => hapticTap()}>
              <Link to="/bible">Open Bible</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-2.5">
            <SearchInput
              value={searchQuery}
              onValueChange={setSearchQuery}
              placeholder="Search visited passages…"
              aria-label="Search reading history"
            />

            <div className="flex items-center justify-between gap-2">
              <SearchScopePicker
                testament={scope.testament}
                scopedBook={scopedBook}
                currentBook={currentBook}
                dialogTitle="Filter Reading History"
                dialogDescription="Limit reading history to a testament or a single book of the Bible."
                onSelectScope={setScope}
              />

              {hasActiveFilters && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {filteredVisitCount.toLocaleString()}{' '}
                  {filteredVisitCount === 1 ? 'passage' : 'passages'}
                </span>
              )}
            </div>
          </div>

          {filteredDays.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2.5 py-10 text-center">
                <p className="text-sm text-muted-foreground">No matching reading history found.</p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      hapticTap()
                      setSearchQuery('')
                      setScope({})
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="relative space-y-6 pl-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
              {filteredDays.map(({ dateKey, visits }) => (
                <section key={dateKey} className="relative space-y-2">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[18px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-primary bg-background"
                  />
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-serif text-base font-semibold text-foreground">
                      {formatDayLabel(dateKey, todayKey, yesterdayKey)}
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      {visits.length} {visits.length === 1 ? 'passage' : 'passages'}
                    </span>
                  </div>

                  <Card>
                    <CardContent className="divide-y p-0">
                      {visits.map((visit) => (
                        <Link
                          key={`${dateKey}-${visit.bookId}-${visit.chapter}`}
                          to="/bible"
                          search={{ book: visit.bookId, chapter: visit.chapter }}
                          onClick={() => hapticTap()}
                          className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent"
                        >
                          <span className="font-medium text-foreground">
                            {visit.bookName} {visit.chapter}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </Link>
                      ))}
                    </CardContent>
                  </Card>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

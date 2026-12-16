import { Link, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowRight, BookOpen } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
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
  const { days, loading, error } = useBibleHistoryList()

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
        backLabel="Back to books"
      />

      {loading ? (
        <LoadingSpinner label="Loading history…" className="py-12" />
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : days.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <BookOpen className="h-6 w-6 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">No passages visited yet</p>
            <p className="text-xs text-muted-foreground">
              Chapters you open in the Bible Reader will appear here by day.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="relative space-y-6 pl-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
          {days.map(({ dateKey, visits }) => (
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
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent"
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
    </div>
  )
}

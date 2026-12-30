import { useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import type { ApiDatasetEventSummary } from 'free-use-bible-api'
import { Calendar, ChevronRight, Clock, GitBranch } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { BibleGraphControls } from '@/features/bible/components/BibleGraphControls'
import { useBibleGraph } from '@/features/bible/hooks/useBibleGraph'
import {
  BIBLICAL_ERAS,
  type BiblicalEraId,
  formatEventStartDate,
  getBiblicalEraForDate,
  parseEventStartYear,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface IndexedEvent {
  event: ApiDatasetEventSummary
  eraId: Exclude<BiblicalEraId, 'all'>
  yearSort: number
  dateLabel: string | null
}

/**
 * Chronological Bible Timeline powered by the offline Theographic events directory (450 events),
 * grouped by biblical era with search and instant drill-down to parallel Scripture passages.
 */
export function BibleTimelinePage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const search = useSearch({ from: '/bible/timeline' })
  const bibleGraph = useBibleGraph()

  const [query, setQuery] = useState('')
  const selectedEra: BiblicalEraId = search.era ?? 'all'

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible' })
    }
  }

  const selectEra = (era: BiblicalEraId) => {
    hapticTap()
    void navigate({
      to: '/bible/timeline',
      search: era === 'all' ? {} : { era },
      replace: true,
    })
  }

  const indexedEvents = useMemo<IndexedEvent[]>(() => {
    const events = bibleGraph.directory?.events ?? []
    return events
      .map((ev) => ({
        event: ev,
        eraId: getBiblicalEraForDate(ev.startDate),
        yearSort: parseEventStartYear(ev.startDate) ?? 99999,
        dateLabel: formatEventStartDate(ev.startDate),
      }))
      .sort((a, b) => a.yearSort - b.yearSort || a.event.name.localeCompare(b.event.name))
  }, [bibleGraph.directory?.events])

  const trimmedQuery = query.trim().toLowerCase()

  const groupedByEra = useMemo(() => {
    const filtered = indexedEvents.filter((item) => {
      if (selectedEra !== 'all' && item.eraId !== selectedEra) return false
      if (!trimmedQuery) return true
      return (
        item.event.name.toLowerCase().includes(trimmedQuery) ||
        (item.dateLabel?.toLowerCase().includes(trimmedQuery) ?? false)
      )
    })

    const map = new Map<Exclude<BiblicalEraId, 'all'>, IndexedEvent[]>()
    for (const item of filtered) {
      const bucket = map.get(item.eraId)
      if (bucket) {
        bucket.push(item)
      } else {
        map.set(item.eraId, [item])
      }
    }

    return BIBLICAL_ERAS.filter((era) => map.has(era.id)).map((era) => ({
      era,
      items: map.get(era.id)!,
    }))
  }, [indexedEvents, selectedEra, trimmedQuery])

  const totalMatching = groupedByEra.reduce((sum, g) => sum + g.items.length, 0)

  if (bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Bible Timeline" onBack={handleBack} backLabel="Back" />
        <LoadingSpinner label="Loading timeline…" className="py-16" />
      </div>
    )
  }

  if (!bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Bible Timeline"
          subtitle="Chronological events across Scripture"
          onBack={handleBack}
          backLabel="Back"
        />
        <Card>
          <CardContent className="p-4 sm:p-5">
            <BibleGraphControls />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        title="Bible Timeline"
        subtitle={`${indexedEvents.length.toLocaleString()} historical events across Scripture`}
        onBack={handleBack}
        backLabel="Back"
      />

      <SearchInput
        value={query}
        onValueChange={setQuery}
        placeholder="Filter events or dates (e.g. Exodus, Pentecost, 30)…"
        aria-label="Filter Bible timeline events"
      />

      {/* Era Filter Strip */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={selectedEra === 'all'}
          onClick={() => selectEra('all')}
          className={cn(
            'inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            selectedEra === 'all'
              ? 'border-primary bg-primary/12 text-foreground'
              : 'border-border/80 bg-card/70 text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          All Eras
        </button>
        {BIBLICAL_ERAS.map((era) => (
          <button
            key={era.id}
            type="button"
            aria-pressed={selectedEra === era.id}
            onClick={() => selectEra(era.id)}
            className={cn(
              'inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selectedEra === era.id
                ? 'border-primary bg-primary/12 text-foreground'
                : 'border-border/80 bg-card/70 text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {era.shortLabel}
          </button>
        ))}
      </div>

      {totalMatching === 0 ? (
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <Clock className="mx-auto h-7 w-7 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              No timeline events match your current filter.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                hapticTap()
                setQuery('')
                if (selectedEra !== 'all') selectEra('all')
              }}
            >
              Clear filters
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {groupedByEra.map(({ era, items }) => (
            <section key={era.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="font-serif text-base font-semibold text-foreground">{era.label}</h2>
                <span className="text-xs text-muted-foreground">
                  {era.rangeLabel} · {items.length}
                </span>
              </div>

              <Card>
                <div className="divide-y divide-border/75">
                  {items.map(({ event, dateLabel }) => (
                    <Link
                      key={event.id}
                      to="/bible/graph/$type/$id"
                      params={{ type: 'events', id: event.id }}
                      onClick={() => {
                        hapticTap()
                        window.scrollTo({ top: 0 })
                      }}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {event.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {dateLabel ? `${dateLabel} · ` : ''}
                            {event.numberOfReferences}{' '}
                            {event.numberOfReferences === 1 ? 'reference' : 'references'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </Card>
            </section>
          ))}
        </div>
      )}

      <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-[11px] text-muted-foreground">
        <GitBranch className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Dates follow Dr. Floyd Nolen Jones / Ussher chronology via Theographic.</span>
      </p>
    </div>
  )
}

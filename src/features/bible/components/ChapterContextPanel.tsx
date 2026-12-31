import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ApiDatasetEntityChapterData } from 'free-use-bible-api'
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  GitBranch,
  PanelRightOpen,
} from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import { getBibleEntityMeta } from '@/features/bible/lib/bibleEntityTheme'
import {
  type BibleGraphEntityType,
  formatAstronomicalYear,
  formatEventDuration,
  formatEventStartDate,
  formatVerseRefLabel,
  parseEastonParagraphs,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface ChapterContextPanelProps {
  bookId: string
  chapter: number
  passageTitle: string
  chapterData: ApiDatasetEntityChapterData | null
  loading: boolean
  onSelectVerse?: (verse: number) => void
  onClose?: () => void
  /** When true (e.g. mobile slide-over drawer), closes the panel upon navigating away. */
  closeOnNavigate?: boolean
  className?: string
}

type CategoryFilter = 'all' | 'people' | 'places' | 'events'

interface SelectedEntityRef {
  type: BibleGraphEntityType
  id: string
  name: string
}

function InlineEntityDetail({
  entity,
  onSelectRelated,
  onClosePanel,
}: {
  entity: SelectedEntityRef
  onSelectRelated: (next: SelectedEntityRef) => void
  onClosePanel?: () => void
}) {
  const { data: payload, isPending, isError } = useTheographicEntity(entity.type, entity.id, true)

  if (isPending) {
    return <LoadingSpinner label={`Loading ${entity.name}…`} className="py-10" />
  }

  if (isError || !payload) {
    return (
      <div className="space-y-2 py-8 text-center">
        <p className="text-sm font-medium text-foreground">Couldn’t load details</p>
        <p className="text-xs text-muted-foreground">
          Connect to the internet once to cache details for {entity.name}.
        </p>
      </div>
    )
  }

  const renderRefPills = (
    label: string,
    items: ReadonlyArray<{ id: string; type: string; name?: string }> | undefined,
  ) => {
    if (!items || items.length === 0) return null
    return (
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {items.slice(0, 12).map((item) => {
            const targetType =
              item.type === 'people' ||
              item.type === 'places' ||
              item.type === 'events' ||
              item.type === 'groups'
                ? item.type
                : 'people'
            return (
              <button
                key={`${targetType}:${item.id}`}
                type="button"
                onClick={() => {
                  hapticTap()
                  onSelectRelated({
                    type: targetType,
                    id: item.id,
                    name: item.name ?? item.id,
                  })
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BibleEntityIcon type={targetType} className="h-3 w-3" />
                <span className="truncate">{item.name ?? item.id}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (payload.type === 'people') {
    const person = payload.data
    const lifespan =
      person.birthYear !== undefined || person.deathYear !== undefined
        ? [
            person.birthYear !== undefined ? formatAstronomicalYear(person.birthYear) : '?',
            person.deathYear !== undefined ? formatAstronomicalYear(person.deathYear) : '?',
          ].join(' – ')
        : person.minYear !== undefined && person.maxYear !== undefined
          ? `${formatAstronomicalYear(person.minYear)} – ${formatAstronomicalYear(person.maxYear)}`
          : null

    const bio = parseEastonParagraphs(person.description)[0] ?? null

    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {person.gender && (
              <Badge variant="secondary" className="text-[11px]">
                {person.gender}
              </Badge>
            )}
            {lifespan && (
              <Badge variant="outline" className="text-[11px] tabular-nums">
                {lifespan}
              </Badge>
            )}
          </div>
          {person.alsoCalled && person.alsoCalled.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Also called: <span className="text-foreground">{person.alsoCalled.join(', ')}</span>
            </p>
          )}
        </div>

        {bio && (
          <p className="line-clamp-6 text-xs leading-relaxed text-muted-foreground">{bio}</p>
        )}

        {renderRefPills('Parents', [...(person.father ?? []), ...(person.mother ?? [])])}
        {renderRefPills('Spouses', person.partners)}
        {renderRefPills('Children', person.children)}
        {renderRefPills('Groups', person.memberOf)}
        {renderRefPills('Key Events', person.events)}

        <div className="border-t border-border/60 pt-3">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              hapticTap()
              onClosePanel?.()
            }}
          >
            <Link to="/bible/graph/$type/$id" params={{ type: 'people', id: person.id }}>
              <span>
                Full profile &amp; {person.references.length}{' '}
                {person.references.length === 1 ? 'reference' : 'references'}
              </span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  if (payload.type === 'places') {
    const place = payload.data
    const bio = parseEastonParagraphs(place.description)[0] ?? null

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {place.featureType && (
            <Badge variant="secondary" className="text-[11px]">
              {place.featureType}
            </Badge>
          )}
          <Badge variant="outline" className="text-[11px] tabular-nums">
            {place.references.length} {place.references.length === 1 ? 'verse' : 'verses'}
          </Badge>
        </div>

        {place.aliases && place.aliases.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Also known as: <span className="text-foreground">{place.aliases.join(', ')}</span>
          </p>
        )}

        {bio && (
          <p className="line-clamp-6 text-xs leading-relaxed text-muted-foreground">{bio}</p>
        )}

        {renderRefPills('Events Here', place.events)}

        <div className="border-t border-border/60 pt-3">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              hapticTap()
              onClosePanel?.()
            }}
          >
            <Link to="/bible/graph/$type/$id" params={{ type: 'places', id: place.id }}>
              <span>Full place details &amp; references</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  if (payload.type === 'events') {
    const ev = payload.data
    const dateLabel = formatEventStartDate(ev.startDate)
    const durationLabel = formatEventDuration(ev.duration)

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {dateLabel && (
            <Badge variant="secondary" className="text-[11px] tabular-nums">
              {dateLabel}
            </Badge>
          )}
          {durationLabel && (
            <Badge variant="outline" className="text-[11px]">
              {durationLabel}
            </Badge>
          )}
        </div>

        {renderRefPills('Participants', ev.participants)}
        {renderRefPills('Locations', ev.locations)}
        {ev.predecessor && renderRefPills('Preceded By', [ev.predecessor])}

        {ev.references.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Passages
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ev.references.slice(0, 6).map((ref, idx) => (
                <Link
                  key={`${ref.book}:${ref.chapter}:${ref.verse}:${idx}`}
                  to="/bible"
                  search={{
                    book: ref.book,
                    chapter: ref.chapter,
                    verse: ref.verse,
                    ...(ref.endVerse && ref.endVerse > ref.verse ? { endVerse: ref.endVerse } : {}),
                  }}
                  onClick={() => {
                    hapticTap()
                    onClosePanel?.()
                  }}
                  className="inline-flex min-h-8 items-center rounded-lg border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent"
                >
                  {formatVerseRefLabel(ref)}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-border/60 pt-3">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              hapticTap()
              onClosePanel?.()
            }}
          >
            <Link to="/bible/graph/$type/$id" params={{ type: 'events', id: ev.id }}>
              <span>Full event details &amp; references</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  const group = payload.data
  const members = group.members ?? []
  return (
    <div className="space-y-4">
      <Badge variant="secondary" className="text-[11px] tabular-nums">
        {members.length} {members.length === 1 ? 'member' : 'members'}
      </Badge>
      {renderRefPills('Members', members)}
      <div className="border-t border-border/60 pt-3">
        <Button
          asChild
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => {
            hapticTap()
            onClosePanel?.()
          }}
        >
          <Link to="/bible/graph/$type/$id" params={{ type: 'groups', id: group.id }}>
            <span>View all group members</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  )
}

/**
 * Chapter-scoped Bible Graph sidebar/drawer showing People, Places, and Events
 * mentioned in the current chapter with clickable verse chips and inline entity drill-down.
 */
export function ChapterContextPanel({
  bookId,
  chapter,
  passageTitle,
  chapterData,
  loading,
  onSelectVerse,
  onClose,
  closeOnNavigate = false,
  className,
}: ChapterContextPanelProps) {
  const chapterKey = `${bookId}:${chapter}`
  const [prevChapterKey, setPrevChapterKey] = useState(chapterKey)
  const [filter, setFilter] = useState<CategoryFilter>('all')
  const [detailStack, setDetailStack] = useState<SelectedEntityRef[]>([])

  if (prevChapterKey !== chapterKey) {
    setPrevChapterKey(chapterKey)
    if (detailStack.length > 0) setDetailStack([])
    if (filter !== 'all') setFilter('all')
  }

  const activeEntity = detailStack[detailStack.length - 1] ?? null
  const people = chapterData?.people ?? []
  const places = chapterData?.places ?? []
  const events = chapterData?.events ?? []
  const totalCount = people.length + places.length + events.length

  const pushEntity = (entity: SelectedEntityRef) => {
    setDetailStack((prev) => [...prev, entity])
  }

  const popEntity = () => {
    hapticTap()
    setDetailStack((prev) => prev.slice(0, -1))
  }

  const renderVerseChips = (verses: readonly number[]) => {
    if (verses.length === 0) return null
    const shown = verses.slice(0, 6)
    const remaining = verses.length - shown.length
    return (
      <div className="mt-1.5 flex flex-wrap gap-1">
        {shown.map((v) => (
          <button
            key={v}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              hapticTap()
              onSelectVerse?.(v)
            }}
            className="inline-flex h-6 min-w-7 cursor-pointer items-center justify-center rounded-md bg-muted/75 px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Highlight verse ${v}`}
          >
            v.{v}
          </button>
        ))}
        {remaining > 0 && (
          <span className="inline-flex h-6 items-center px-1 text-[11px] text-muted-foreground">
            +{remaining}
          </span>
        )}
      </div>
    )
  }

  return (
    <Card
      className={cn(
        '-mx-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-x-0 shadow-none md:mx-0 md:h-full md:rounded-xl md:border-x md:shadow-xs',
        className,
      )}
    >
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
          {activeEntity ? (
            <div className="flex min-w-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-ml-1.5 h-9 w-9 shrink-0 text-muted-foreground sm:h-8 sm:w-8"
                onClick={popEntity}
                aria-label="Back to chapter context"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <h2 className="truncate font-serif text-base font-semibold leading-tight">
                  {activeEntity.name}
                </h2>
                <p className="text-xs capitalize text-muted-foreground">
                  {activeEntity.type === 'people'
                    ? 'Person'
                    : activeEntity.type === 'places'
                      ? 'Place'
                      : activeEntity.type === 'events'
                        ? 'Event'
                        : 'People Group'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <GitBranch className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-serif text-lg font-semibold leading-tight">Chapter Context</h2>
                <p className="truncate text-xs text-muted-foreground">{passageTitle}</p>
              </div>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1">
            {!activeEntity && (
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-muted-foreground sm:h-8 sm:w-8"
              >
                <Link
                  to="/bible/timeline"
                  search={
                    chapterData?.events?.[0]?.id
                      ? { event: chapterData.events[0].id }
                      : {}
                  }
                  onClick={() => {
                    hapticTap()
                    if (closeOnNavigate) onClose?.()
                  }}
                  aria-label="Open Timeline"
                  title="Timeline"
                >
                  <Clock className="h-4 w-4" />
                </Link>
              </Button>
            )}

            {onClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-muted-foreground sm:h-8 sm:w-8"
                onClick={() => {
                  hapticTap()
                  onClose()
                }}
                aria-label="Close chapter context"
              >
                <PanelRightOpen className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 md:px-5">
          {activeEntity ? (
            <InlineEntityDetail
              entity={activeEntity}
              onSelectRelated={pushEntity}
              onClosePanel={closeOnNavigate ? onClose : undefined}
            />
          ) : loading ? (
            <LoadingSpinner label={`Loading context for ${passageTitle}…`} className="py-10" />
          ) : totalCount === 0 ? (
            <div className="space-y-1.5 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No graph entries for this chapter</p>
              <p className="text-xs text-muted-foreground">
                This chapter has no linked people, places, or historical events in Theographic.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Category Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${totalCount})` },
                    ...(people.length > 0 ? [{ id: 'people', label: `People (${people.length})` }] : []),
                    ...(places.length > 0 ? [{ id: 'places', label: `Places (${places.length})` }] : []),
                    ...(events.length > 0 ? [{ id: 'events', label: `Events (${events.length})` }] : []),
                  ] as ReadonlyArray<{ id: CategoryFilter; label: string }>
                ).map((tab) => {
                  const isActive = filter === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        hapticTap()
                        setFilter(tab.id)
                      }}
                      className={cn(
                        'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? tab.id === 'all'
                            ? 'border-primary bg-primary/12 text-foreground'
                            : getBibleEntityMeta(tab.id).activePillClass
                          : 'border-border/80 bg-background/50 text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                      )}
                    >
                      {tab.id !== 'all' && <BibleEntityIcon type={tab.id} className="h-3 w-3" />}
                      <span>{tab.label}</span>
                    </button>
                  )
                })}
              </div>

              {(filter === 'all' || filter === 'people') && people.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    People
                  </p>
                  <div className="space-y-1.5">
                    {people.map((person) => (
                      <div
                        key={person.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          hapticTap()
                          pushEntity({ type: 'people', id: person.id, name: person.name })
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            hapticTap()
                            pushEntity({ type: 'people', id: person.id, name: person.name })
                          }
                        }}
                        className="cursor-pointer rounded-xl border border-border/75 bg-background/50 px-3 py-2.5 transition-colors hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <BibleEntityIcon type="people" className="h-3.5 w-3.5" />
                            <span className="truncate text-sm font-medium text-foreground">
                              {person.name}
                            </span>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </div>
                        {renderVerseChips(person.verses)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(filter === 'all' || filter === 'places') && places.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Places
                  </p>
                  <div className="space-y-1.5">
                    {places.map((place) => (
                      <div
                        key={place.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          hapticTap()
                          pushEntity({ type: 'places', id: place.id, name: place.name })
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            hapticTap()
                            pushEntity({ type: 'places', id: place.id, name: place.name })
                          }
                        }}
                        className="cursor-pointer rounded-xl border border-border/75 bg-background/50 px-3 py-2.5 transition-colors hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <BibleEntityIcon type="places" className="h-3.5 w-3.5" />
                            <span className="truncate text-sm font-medium text-foreground">
                              {place.name}
                            </span>
                            {place.featureType && (
                              <span className="shrink-0 text-[11px] text-muted-foreground">
                                · {place.featureType}
                              </span>
                            )}
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </div>
                        {renderVerseChips(place.verses)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(filter === 'all' || filter === 'events') && events.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Events
                  </p>
                  <div className="space-y-1.5">
                    {events.map((ev) => {
                      const dateLabel = formatEventStartDate(ev.startDate)
                      return (
                        <div
                          key={ev.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            hapticTap()
                            pushEntity({ type: 'events', id: ev.id, name: ev.name })
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              hapticTap()
                              pushEntity({ type: 'events', id: ev.id, name: ev.name })
                            }
                          }}
                          className="cursor-pointer rounded-xl border border-border/75 bg-background/50 px-3 py-2.5 transition-colors hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <BibleEntityIcon type="events" className="h-3.5 w-3.5" />
                              <span className="truncate text-sm font-medium text-foreground">
                                {ev.name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {dateLabel && (
                                <span className="text-[11px] tabular-nums text-muted-foreground">
                                  {dateLabel}
                                </span>
                              )}
                              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                            </div>
                          </div>
                          {renderVerseChips(ev.verses)}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

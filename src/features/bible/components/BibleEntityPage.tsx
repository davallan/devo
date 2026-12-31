import { type ReactNode, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useCanGoBack, useNavigate, useParams, useRouter } from '@tanstack/react-router'
import type { DatasetEntityRef, VerseRef } from 'free-use-bible-api'
import {
  ArrowRight,
  BookOpen,
  Clock,
  GitBranch,
  MapPin,
} from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { useBibleGraph, useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import {
  BIBLE_GRAPH_MAP_QUERY_KEY,
  fetchBibleGraphMapDataset,
  getAssociatedEntitiesFromGraph,
  getEventGraphInverseLinks,
} from '@/features/bible/lib/bibleGraphMap'
import {
  type BibleGraphEntityType,
  BIBLICAL_ERAS,
  formatAstronomicalYear,
  formatEventDuration,
  formatEventStartDate,
  formatVerseRefLabel,
  getBiblicalEraForDate,
  parseEastonParagraphs,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const VALID_TYPES = new Set<BibleGraphEntityType>(['people', 'places', 'events', 'groups'])

function normalizeRefType(raw: string): BibleGraphEntityType {
  if (raw === 'people' || raw === 'places' || raw === 'events' || raw === 'groups') {
    return raw
  }
  return 'people'
}

interface EntityPillItem extends DatasetEntityRef {
  roleLabel?: string
}

function EntityLinkPills({
  title,
  items,
  showCount = false,
  initialLimit,
}: {
  title: string
  items?: readonly EntityPillItem[]
  showCount?: boolean
  initialLimit?: number
}) {
  const [expanded, setExpanded] = useState(false)
  if (!items || items.length === 0) return null

  const visibleItems =
    !expanded && initialLimit && items.length > initialLimit
      ? items.slice(0, initialLimit)
      : items
  const remaining = items.length - visibleItems.length

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {title}
        {showCount && items.length > 1 ? ` (${items.length})` : ''}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {visibleItems.map((item) => {
          const targetType = normalizeRefType(item.type)
          return (
            <Link
              key={`${targetType}:${item.id}:${item.roleLabel ?? ''}`}
              to="/bible/graph/$type/$id"
              params={{ type: targetType, id: item.id }}
              onClick={() => {
                hapticTap()
                window.scrollTo({ top: 0 })
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
            >
              <BibleEntityIcon type={targetType} className="h-3.5 w-3.5" />
              <span>{item.name ?? item.id}</span>
              {item.roleLabel && (
                <span className="text-[11px] font-normal text-muted-foreground">
                  · {item.roleLabel}
                </span>
              )}
            </Link>
          )
        })}
        {remaining > 0 && (
          <button
            type="button"
            onClick={() => {
              hapticTap()
              setExpanded(true)
            }}
            className="inline-flex min-h-9 cursor-pointer items-center rounded-full border border-border/75 bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:min-h-8"
          >
            +{remaining} more
          </button>
        )}
        {expanded && initialLimit && items.length > initialLimit && (
          <button
            type="button"
            onClick={() => {
              hapticTap()
              setExpanded(false)
            }}
            className="inline-flex min-h-9 cursor-pointer items-center rounded-full border border-border/75 bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:min-h-8"
          >
            Show less
          </button>
        )}
      </div>
    </div>
  )
}

function formatPrecisionLabel(precision?: string): string | null {
  if (!precision) return null
  const map: Record<string, string> = {
    Precise: 'Precise location',
    Center: 'Approximate center',
    Rough: 'Approximate location',
    'Related-Within': 'Within region',
    'Related-Surrounding': 'Surrounding region',
    Unlocated: 'Location uncertain',
  }
  return map[precision] ?? precision
}

function ReferencesCard({ references }: { references: readonly VerseRef[] }) {
  const [showAll, setShowAll] = useState(false)
  const [selectedBook, setSelectedBook] = useState<string>('all')

  const bookCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const ref of references) {
      counts.set(ref.book, (counts.get(ref.book) ?? 0) + 1)
    }
    return Array.from(counts.entries()).map(([code, count]) => ({
      code,
      name: getBibleBook(code)?.name ?? code,
      count,
    }))
  }, [references])

  if (references.length === 0) return null

  const INITIAL_LIMIT = 24
  const showBookFilters = references.length > INITIAL_LIMIT && bookCounts.length > 1
  const activeBook =
    selectedBook !== 'all' && bookCounts.some((b) => b.code === selectedBook)
      ? selectedBook
      : 'all'
  const filtered =
    activeBook === 'all' ? references : references.filter((ref) => ref.book === activeBook)
  const displayed = showAll ? filtered : filtered.slice(0, INITIAL_LIMIT)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Scripture Appearances</span>
          </CardTitle>
          <span className="text-xs tabular-nums text-muted-foreground">
            {filtered.length.toLocaleString()}{' '}
            {filtered.length === 1 ? 'reference' : 'references'}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {showBookFilters && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              aria-pressed={activeBook === 'all'}
              onClick={() => {
                hapticTap()
                setSelectedBook('all')
                setShowAll(false)
              }}
              className={cn(
                'inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors',
                activeBook === 'all'
                  ? 'border-primary/50 bg-primary/12 text-primary'
                  : 'border-border/80 bg-background/60 text-muted-foreground hover:text-foreground',
              )}
            >
              All ({references.length})
            </button>
            {bookCounts.map((b) => (
              <button
                key={b.code}
                type="button"
                aria-pressed={activeBook === b.code}
                onClick={() => {
                  hapticTap()
                  setSelectedBook(b.code)
                  setShowAll(false)
                }}
                className={cn(
                  'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors',
                  activeBook === b.code
                    ? 'border-primary/50 bg-primary/12 text-primary'
                    : 'border-border/80 bg-background/60 text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{b.name}</span>
                <span className="tabular-nums opacity-75">{b.count}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {displayed.map((ref, idx) => (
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
                window.scrollTo({ top: 0 })
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border/80 bg-background/60 px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
            >
              <span>{formatVerseRefLabel(ref)}</span>
            </Link>
          ))}
        </div>

        {filtered.length > INITIAL_LIMIT && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              hapticTap()
              setShowAll((prev) => !prev)
            }}
          >
            {showAll
              ? 'Show fewer references'
              : `Show all ${filtered.length.toLocaleString()} references`}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function DescriptionCard({ paragraphs }: { paragraphs?: readonly string[] }) {
  const [expanded, setExpanded] = useState(false)
  const cleaned = useMemo(() => parseEastonParagraphs(paragraphs), [paragraphs])
  if (cleaned.length === 0) return null

  const totalChars = cleaned.reduce((sum, p) => sum + p.length, 0)
  const isLong = cleaned.length > 2 || totalChars > 650
  const visible = isLong && !expanded ? cleaned.slice(0, 2) : cleaned

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Background</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-3 font-reading text-sm leading-relaxed text-foreground">
          {visible.map((p, idx) => (
            <p
              key={idx}
              className={
                isLong && !expanded && idx === visible.length - 1 ? 'line-clamp-4' : undefined
              }
            >
              {p}
            </p>
          ))}
        </div>
        {isLong && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 text-primary"
            onClick={() => {
              hapticTap()
              setExpanded((prev) => !prev)
            }}
          >
            {expanded ? 'Show less' : 'Read more'}
          </Button>
        )}
        <p className="text-[11px] text-muted-foreground">
          Source: Easton’s Bible Dictionary (public domain) via Theographic Bible Metadata.
        </p>
      </CardContent>
    </Card>
  )
}

function EntityPageHeader({
  title,
  subtitle,
  onBack,
  resourceLinks,
}: {
  title: string
  subtitle?: string
  onBack: () => void
  resourceLinks?: ReactNode
}) {
  return (
    <div className="space-y-2.5">
      <PageHeader
        title={title}
        subtitle={subtitle}
        onBack={onBack}
        backLabel="Back"
        actions={
          resourceLinks ? (
            <div className="hidden items-center gap-1.5 sm:flex">{resourceLinks}</div>
          ) : undefined
        }
      />
      {resourceLinks && (
        <div className="flex flex-wrap items-center gap-1.5 sm:hidden">{resourceLinks}</div>
      )}
    </div>
  )
}

/**
 * Deep-linkable detail page for any Theographic Bible Graph entity
 * (`people`, `places`, `events`, or `groups`).
 */
export function BibleEntityPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const canGoBack = useCanGoBack()
  const params = useParams({ from: '/bible/graph/$type/$id' })
  const bibleGraph = useBibleGraph()
  const [groupMemberQuery, setGroupMemberQuery] = useState('')

  const entityType: BibleGraphEntityType = VALID_TYPES.has(params.type as BibleGraphEntityType)
    ? (params.type as BibleGraphEntityType)
    : 'people'

  const { data: payload, isPending, isError } = useTheographicEntity(
    entityType,
    params.id,
    bibleGraph.isActive,
  )

  const graphDatasetQuery = useQuery({
    queryKey: BIBLE_GRAPH_MAP_QUERY_KEY,
    queryFn: fetchBibleGraphMapDataset,
    enabled: bibleGraph.isActive,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  const graphDataset = graphDatasetQuery.data ?? null

  const personGraphInfo = useMemo(
    () =>
      entityType === 'people'
        ? getAssociatedEntitiesFromGraph(graphDataset, 'person', params.id)
        : null,
    [graphDataset, entityType, params.id],
  )

  const placeGraphInfo = useMemo(
    () =>
      entityType === 'places'
        ? getAssociatedEntitiesFromGraph(graphDataset, 'location', params.id)
        : null,
    [graphDataset, entityType, params.id],
  )

  const eventInverseLinks = useMemo(
    () =>
      entityType === 'events' ? getEventGraphInverseLinks(graphDataset, params.id) : null,
    [graphDataset, entityType, params.id],
  )

  const isGroupInGraph = useMemo(
    () =>
      entityType === 'groups' && graphDataset
        ? graphDataset.nodes.some((n) => n.id === params.id && n.type === 'group')
        : true,
    [graphDataset, entityType, params.id],
  )

  const handleBack = () => {
    if (canGoBack) {
      router.history.back()
    } else {
      void navigate({ to: '/bible' })
    }
  }

  if (!bibleGraph.isLoadingDirectory && !bibleGraph.isActive) {
    return (
      <div className="space-y-4">
        <PageHeader title="Bible Graph Data" onBack={handleBack} backLabel="Back" />
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <GitBranch className="mx-auto h-7 w-7 text-primary/70" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-serif text-base font-semibold">Bible Graph Data is turned off</p>
              <p className="mx-auto max-w-sm text-xs text-muted-foreground">
                Enable the Bible Graph Data add-on in Settings to explore biblical people, places,
                family trees, and events.
              </p>
            </div>
            <Button asChild size="sm">
              <Link to="/settings">Open Settings</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (isPending || bibleGraph.isLoadingDirectory) {
    return (
      <div className="space-y-4">
        <PageHeader title="Loading…" onBack={handleBack} backLabel="Back" />
        <LoadingSpinner label="Loading details…" className="py-16" />
      </div>
    )
  }

  if (isError || !payload) {
    return (
      <div className="space-y-4">
        <PageHeader title="Details unavailable" onBack={handleBack} backLabel="Back" />
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              Could not load these details. Connect to the internet once to cache them locally.
            </p>
            <Button variant="outline" size="sm" onClick={handleBack}>
              Go Back
            </Button>
          </CardContent>
        </Card>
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

    const hasFamily = Boolean(
      person.father?.length ||
        person.mother?.length ||
        person.partners?.length ||
        person.children?.length ||
        person.siblings?.length ||
        person.halfSiblingsSameFather?.length ||
        person.halfSiblingsSameMother?.length,
    )

    const associatedPlaces: DatasetEntityRef[] = (personGraphInfo?.associatedPlaces ?? []).map(
      (pl) => ({ id: pl.id, type: 'places', name: pl.name }),
    )
    const hasGeocodedPlaces =
      (personGraphInfo?.associatedPlaces.some((pl) => typeof pl.lat === 'number') ?? false) ||
      Boolean(person.events && person.events.length > 0)
    const showGraphButton =
      Boolean(personGraphInfo?.inGraph) || Boolean(person.events && person.events.length > 0)

    return (
      <div className="space-y-4 pb-6">
        <EntityPageHeader
          title={person.name}
          subtitle={
            [
              'Biblical Person',
              person.gender,
              lifespan,
            ]
              .filter(Boolean)
              .join(' · ')
          }
          onBack={handleBack}
          resourceLinks={
            hasGeocodedPlaces || showGraphButton ? (
              <>
                {hasGeocodedPlaces && (
                  <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                    <Link to="/bible/map" search={{ person: person.id }}>
                      <MapPin className="h-3.5 w-3.5" />
                      <span>Map</span>
                    </Link>
                  </Button>
                )}
                {showGraphButton && (
                  <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                    <Link to="/bible/graph" search={{ focus: person.id }}>
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Graph</span>
                    </Link>
                  </Button>
                )}
              </>
            ) : undefined
          }
        />

        {(person.alsoCalled?.length || person.birthPlace || person.deathPlace || person.memberOf?.length) && (
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              {person.alsoCalled && person.alsoCalled.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Also called:{' '}
                  <span className="font-medium text-foreground">
                    {person.alsoCalled.join(', ')}
                  </span>
                </p>
              )}
              {(person.birthPlace || person.deathPlace) && (
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {person.birthPlace && (
                    <span>
                      Born:{' '}
                      <Link
                        to="/bible/graph/$type/$id"
                        params={{ type: 'places', id: person.birthPlace.id }}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {person.birthPlace.name ?? person.birthPlace.id}
                      </Link>
                    </span>
                  )}
                  {person.deathPlace && (
                    <span>
                      Died:{' '}
                      <Link
                        to="/bible/graph/$type/$id"
                        params={{ type: 'places', id: person.deathPlace.id }}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {person.deathPlace.name ?? person.deathPlace.id}
                      </Link>
                    </span>
                  )}
                </div>
              )}
              <EntityLinkPills title="People Groups" items={person.memberOf} />
            </CardContent>
          </Card>
        )}

        <DescriptionCard paragraphs={person.description} />

        {hasFamily && (() => {
          const byName = (a: DatasetEntityRef, b: DatasetEntityRef) =>
            (a.name ?? a.id).localeCompare(b.name ?? b.id)

          const parentItems: EntityPillItem[] = [
            ...(person.father ?? []).map((p) => ({ ...p, roleLabel: 'Father' })),
            ...(person.mother ?? []).map((p) => ({ ...p, roleLabel: 'Mother' })),
          ]
          const spouseItems: EntityPillItem[] = [...(person.partners ?? [])].sort(byName)
          const siblingItems: EntityPillItem[] = [...(person.siblings ?? [])].sort(byName)
          const fullSiblingIds = new Set(siblingItems.map((s) => s.id))

          const sameFather = (person.halfSiblingsSameFather ?? [])
            .filter((s) => !fullSiblingIds.has(s.id))
            .sort(byName)
          const sameMother = (person.halfSiblingsSameMother ?? [])
            .filter((s) => !fullSiblingIds.has(s.id))
            .sort(byName)
          const tagHalfSides = sameFather.length > 0 && sameMother.length > 0
          const seenHalfIds = new Set<string>()
          const halfSiblingItems: EntityPillItem[] = []
          for (const s of sameFather) {
            if (seenHalfIds.has(s.id)) continue
            seenHalfIds.add(s.id)
            halfSiblingItems.push(tagHalfSides ? { ...s, roleLabel: 'Paternal' } : s)
          }
          for (const s of sameMother) {
            if (seenHalfIds.has(s.id)) continue
            seenHalfIds.add(s.id)
            halfSiblingItems.push(tagHalfSides ? { ...s, roleLabel: 'Maternal' } : s)
          }

          const childItems: EntityPillItem[] = [...(person.children ?? [])].sort(byName)
          const hasUpperRow = parentItems.length > 0 || spouseItems.length > 0
          const hasLowerRow =
            siblingItems.length > 0 || halfSiblingItems.length > 0 || childItems.length > 0

          return (
            <Card key={`family:${person.id}`}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BibleEntityIcon type="people" className="h-4 w-4" />
                  <span>Family &amp; Relationships</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {hasUpperRow && (
                  <div
                    className={cn(
                      'grid grid-cols-1 gap-4',
                      parentItems.length > 0 && spouseItems.length > 0 && 'sm:grid-cols-2',
                    )}
                  >
                    <EntityLinkPills title="Parents" items={parentItems} />
                    <EntityLinkPills
                      title="Spouses"
                      items={spouseItems}
                      showCount
                      initialLimit={10}
                    />
                  </div>
                )}
                {hasUpperRow && hasLowerRow && (
                  <div className="border-t border-border/65" aria-hidden="true" />
                )}
                <EntityLinkPills
                  title="Siblings"
                  items={siblingItems}
                  showCount
                  initialLimit={12}
                />
                <EntityLinkPills
                  title="Half-Siblings"
                  items={halfSiblingItems}
                  showCount
                  initialLimit={12}
                />
                <EntityLinkPills
                  title="Children"
                  items={childItems}
                  showCount
                  initialLimit={12}
                />
              </CardContent>
            </Card>
          )
        })()}

        {associatedPlaces.length > 0 && (
          <Card key={`places:${person.id}`}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <BibleEntityIcon type="places" className="h-4 w-4" />
                <span>Associated Places ({associatedPlaces.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EntityLinkPills
                title="Places in Scripture"
                items={associatedPlaces}
                initialLimit={16}
              />
            </CardContent>
          </Card>
        )}

        {person.events && person.events.length > 0 && (
          <Card key={`events:${person.id}`}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <BibleEntityIcon type="events" className="h-4 w-4" />
                <span>Events ({person.events.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EntityLinkPills
                title="Related Events"
                items={person.events}
                initialLimit={16}
              />
            </CardContent>
          </Card>
        )}

        <ReferencesCard key={`person:${person.id}`} references={person.references} />

        {lifespan && (
          <p className="px-1 text-center text-[11px] text-muted-foreground">
            Dates follow Dr. Floyd Nolen Jones / Ussher biblical chronology.
          </p>
        )}
      </div>
    )
  }

  if (payload.type === 'places') {
    const place = payload.data
    const precisionLabel = formatPrecisionLabel(place.precision)
    const hasCoords =
      typeof place.latitude === 'number' && typeof place.longitude === 'number'
    const showGraphButton =
      Boolean(placeGraphInfo?.inGraph) || Boolean(place.events && place.events.length > 0)

    const alternateNames = Array.from(
      new Set(
        [
          ...(place.aliases ?? []),
          place.kjvName,
          place.esvName,
        ]
          .map((n) => n?.trim())
          .filter(
            (n): n is string =>
              Boolean(n) && n!.toLowerCase() !== place.name.trim().toLowerCase(),
          ),
      ),
    )

    const bornOrDiedIds = new Set([
      ...(place.peopleBorn ?? []).map((p) => p.id),
      ...(place.peopleDied ?? []).map((p) => p.id),
    ])
    const associatedPeople: DatasetEntityRef[] = (placeGraphInfo?.associatedPeople ?? [])
      .filter((p) => !bornOrDiedIds.has(p.id))
      .map((p) => ({ id: p.id, type: 'people', name: p.name }))

    const placeSubtitle = [
      'Biblical Place',
      place.featureType,
      place.featureSubType && place.featureSubType !== place.featureType
        ? place.featureSubType
        : null,
    ]
      .filter(Boolean)
      .join(' · ')

    const hasMetadataCard = Boolean(
      precisionLabel ||
        alternateNames.length > 0 ||
        place.duplicateOf ||
        place.rootPlace ||
        place.peopleBorn?.length ||
        place.peopleDied?.length ||
        associatedPeople.length > 0,
    )

    return (
      <div className="space-y-4 pb-6">
        <EntityPageHeader
          title={place.name}
          subtitle={placeSubtitle}
          onBack={handleBack}
          resourceLinks={
            hasCoords || showGraphButton ? (
              <>
                {hasCoords && (
                  <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                    <Link to="/bible/map" search={{ place: place.id }}>
                      <MapPin className="h-3.5 w-3.5" />
                      <span>Map</span>
                    </Link>
                  </Button>
                )}
                {showGraphButton && (
                  <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                    <Link to="/bible/graph" search={{ focus: place.id }}>
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Graph</span>
                    </Link>
                  </Button>
                )}
              </>
            ) : undefined
          }
        />

        {hasMetadataCard && (
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              {alternateNames.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Also known as:{' '}
                  <span className="font-medium text-foreground">{alternateNames.join(', ')}</span>
                </p>
              )}
              {(place.duplicateOf || place.rootPlace) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                  {place.duplicateOf && (
                    <span>
                      Same location as:{' '}
                      <Link
                        to="/bible/graph/$type/$id"
                        params={{ type: 'places', id: place.duplicateOf.id }}
                        onClick={() => {
                          hapticTap()
                          window.scrollTo({ top: 0 })
                        }}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {place.duplicateOf.name ?? place.duplicateOf.id}
                      </Link>
                    </span>
                  )}
                  {place.rootPlace && (
                    <span>
                      Representative site:{' '}
                      <Link
                        to="/bible/graph/$type/$id"
                        params={{ type: 'places', id: place.rootPlace.id }}
                        onClick={() => {
                          hapticTap()
                          window.scrollTo({ top: 0 })
                        }}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {place.rootPlace.name ?? place.rootPlace.id}
                      </Link>
                    </span>
                  )}
                </div>
              )}
              {precisionLabel && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    variant="outline"
                    className="px-2 py-0.5 text-[11px] font-normal text-muted-foreground"
                  >
                    {precisionLabel}
                  </Badge>
                  {hasCoords && (
                    <Link
                      to="/bible/map"
                      search={{ place: place.id }}
                      onClick={() => hapticTap()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-4"
                    >
                      <span>View on map</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              )}
              <EntityLinkPills title="People Born Here" items={place.peopleBorn} />
              <EntityLinkPills title="People Who Died Here" items={place.peopleDied} />
              <EntityLinkPills title="People Associated Here" items={associatedPeople} />
            </CardContent>
          </Card>
        )}

        <DescriptionCard paragraphs={place.description} />

        {place.events && place.events.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <BibleEntityIcon type="events" className="h-4 w-4" />
                <span>Events Here ({place.events.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EntityLinkPills title="Related Events" items={place.events} />
            </CardContent>
          </Card>
        )}

        <ReferencesCard key={`place:${place.id}`} references={place.references} />
      </div>
    )
  }

  if (payload.type === 'events') {
    const ev = payload.data
    const dateLabel = formatEventStartDate(ev.startDate)
    const durationLabel = formatEventDuration(ev.duration)
    const eraId = getBiblicalEraForDate(ev.startDate)
    const era = BIBLICAL_ERAS.find((item) => item.id === eraId)
    const nextEventRefs: DatasetEntityRef[] = (eventInverseLinks?.nextEvents ?? []).map((n) => ({
      id: n.id,
      type: 'events',
      name: n.name,
    }))
    const subEventRefs: DatasetEntityRef[] = (eventInverseLinks?.subEvents ?? []).map((n) => ({
      id: n.id,
      type: 'events',
      name: n.name,
    }))

    return (
      <div className="space-y-4 pb-6">
        <EntityPageHeader
          title={ev.name}
          subtitle={[dateLabel, era?.label, durationLabel].filter(Boolean).join(' · ') || 'Biblical Event'}
          onBack={handleBack}
          resourceLinks={
            <>
              {ev.locations && ev.locations.length > 0 && (
                <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                  <Link to="/bible/map" search={{ event: ev.id }}>
                    <MapPin className="h-3.5 w-3.5" />
                    <span>Map</span>
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                <Link to="/bible/graph" search={{ focus: ev.id }}>
                  <GitBranch className="h-3.5 w-3.5" />
                  <span>Graph</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
                <Link to="/bible/timeline" search={{ era: eraId, event: ev.id }}>
                  <Clock className="h-3.5 w-3.5" />
                  <span>Timeline</span>
                </Link>
              </Button>
            </>
          }
        />

        {(ev.participants?.length ||
          ev.locations?.length ||
          ev.groups?.length ||
          ev.predecessor ||
          nextEventRefs.length > 0 ||
          ev.partOf ||
          subEventRefs.length > 0) && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <EntityLinkPills title="Participants" items={ev.participants} />
              <EntityLinkPills title="Locations" items={ev.locations} />
              <EntityLinkPills title="People Groups" items={ev.groups} />
              {ev.partOf && <EntityLinkPills title="Part Of" items={[ev.partOf]} />}
              <EntityLinkPills title="Included Events" items={subEventRefs} />
              {ev.predecessor && (
                <EntityLinkPills title="Preceded By" items={[ev.predecessor]} />
              )}
              <EntityLinkPills title="Followed By" items={nextEventRefs} />
            </CardContent>
          </Card>
        )}

        <ReferencesCard key={`event:${ev.id}`} references={ev.references} />

        {dateLabel && (
          <p className="px-1 text-center text-[11px] text-muted-foreground">
            Event chronology follows Dr. Floyd Nolen Jones / Ussher dating.
          </p>
        )}
      </div>
    )
  }

  const group = payload.data
  const members = group.members ?? []
  const trimmedMemberQuery = groupMemberQuery.trim().toLowerCase()
  const filteredMembers = trimmedMemberQuery
    ? members.filter((m) => (m.name ?? m.id).toLowerCase().includes(trimmedMemberQuery))
    : members

  return (
    <div className="space-y-4 pb-6">
      <EntityPageHeader
        title={group.name}
        subtitle={`People Group · ${members.length} ${
          members.length === 1 ? 'member' : 'members'
        }`}
        onBack={handleBack}
        resourceLinks={
          isGroupInGraph ? (
            <Button asChild variant="outline" size="sm" className="h-9 sm:h-8" onClick={() => hapticTap()}>
              <Link to="/bible/graph" search={{ focus: group.id }}>
                <GitBranch className="h-3.5 w-3.5" />
                <span>Graph</span>
              </Link>
            </Button>
          ) : undefined
        }
      />

      {group.events && group.events.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <BibleEntityIcon type="events" className="h-4 w-4" />
              <span>Events ({group.events.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <EntityLinkPills title="Related Events" items={group.events} />
          </CardContent>
        </Card>
      )}

      {members.length > 10 && (
        <SearchInput
          value={groupMemberQuery}
          onValueChange={setGroupMemberQuery}
          placeholder={`Filter ${group.name}…`}
          aria-label={`Filter members of ${group.name}`}
        />
      )}

      <Card>
        <CardContent className="p-4 sm:p-5">
          {filteredMembers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {members.length === 0
                ? 'No individual members are linked to this group in the dataset.'
                : 'No matching members found.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredMembers.map((member) => (
                <Link
                  key={member.id}
                  to="/bible/graph/$type/$id"
                  params={{ type: 'people', id: member.id }}
                  onClick={() => {
                    hapticTap()
                    window.scrollTo({ top: 0 })
                  }}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/60 px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <BibleEntityIcon type="people" className="h-3.5 w-3.5" />
                    <span className="truncate">{member.name ?? member.id}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {members.length > 0 && (
        <div className="flex justify-center">
          <Badge variant="secondary" className="text-xs tabular-nums">
            {filteredMembers.length} of {members.length} shown
          </Badge>
        </div>
      )}

      <ReferencesCard key={`group:${group.id}`} references={group.references} />
    </div>
  )
}

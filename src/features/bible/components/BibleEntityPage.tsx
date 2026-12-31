import { useMemo, useState } from 'react'
import { Link, useCanGoBack, useNavigate, useParams, useRouter } from '@tanstack/react-router'
import type { DatasetEntityRef, VerseRef } from 'free-use-bible-api'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  ExternalLink,
  GitBranch,
  MapPin,
  User,
  Users,
} from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PageHeader } from '@/components/shared/PageHeader'
import { SearchInput } from '@/components/shared/SearchInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useBibleGraph, useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import {
  type BibleGraphEntityType,
  BIBLICAL_ERAS,
  formatAstronomicalYear,
  formatCoordinates,
  formatEventDuration,
  formatEventStartDate,
  formatVerseRefLabel,
  getBiblicalEraForDate,
  parseEastonParagraphs,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'

const VALID_TYPES = new Set<BibleGraphEntityType>(['people', 'places', 'events', 'groups'])

function EntityTypeIcon({
  type,
  className,
}: {
  type: BibleGraphEntityType
  className?: string
}) {
  switch (type) {
    case 'people':
      return <User className={className} aria-hidden="true" />
    case 'places':
      return <MapPin className={className} aria-hidden="true" />
    case 'events':
      return <Calendar className={className} aria-hidden="true" />
    case 'groups':
      return <Users className={className} aria-hidden="true" />
  }
}

function normalizeRefType(raw: string): BibleGraphEntityType {
  if (raw === 'people' || raw === 'places' || raw === 'events' || raw === 'groups') {
    return raw
  }
  return 'people'
}

function EntityLinkPills({
  title,
  items,
}: {
  title: string
  items?: readonly DatasetEntityRef[]
}) {
  if (!items || items.length === 0) return null
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const targetType = normalizeRefType(item.type)
          if (targetType === 'events') {
            return (
              <Link
                key={`events:${item.id}`}
                to="/bible/timeline"
                search={{ event: item.id }}
                onClick={() => hapticTap()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
              >
                <EntityTypeIcon type="events" className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{item.name ?? item.id}</span>
              </Link>
            )
          }
          return (
            <Link
              key={`${targetType}:${item.id}`}
              to="/bible/graph/$type/$id"
              params={{ type: targetType, id: item.id }}
              onClick={() => {
                hapticTap()
                window.scrollTo({ top: 0 })
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
            >
              <EntityTypeIcon type={targetType} className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>{item.name ?? item.id}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function ReferencesCard({ references }: { references: readonly VerseRef[] }) {
  const [showAll, setShowAll] = useState(false)
  if (references.length === 0) return null

  const INITIAL_LIMIT = 24
  const displayed = showAll ? references : references.slice(0, INITIAL_LIMIT)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Scripture Appearances</span>
          </CardTitle>
          <span className="text-xs tabular-nums text-muted-foreground">
            {references.length} {references.length === 1 ? 'reference' : 'references'}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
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

        {references.length > INITIAL_LIMIT && (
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
              : `Show all ${references.length.toLocaleString()} references`}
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
            {expanded ? 'Show less' : 'Read full entry'}
          </Button>
        )}
        <p className="text-[11px] text-muted-foreground">
          Source: Easton’s Bible Dictionary (public domain) via Theographic Bible Metadata.
        </p>
      </CardContent>
    </Card>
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
        <LoadingSpinner label="Loading Bible Graph entry…" className="py-16" />
      </div>
    )
  }

  if (isError || !payload) {
    return (
      <div className="space-y-4">
        <PageHeader title="Entry unavailable" onBack={handleBack} backLabel="Back" />
        <Card>
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              Could not load details for this entry. Connect to the internet once to cache it
              locally.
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

    return (
      <div className="space-y-4 pb-6">
        <PageHeader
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
          backLabel="Back"
          actions={
            person.events && person.events.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                  <Link to="/bible/map" search={{ person: person.id }}>
                    <MapPin className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Map</span>
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                  <Link to="/bible/graph" search={{ focus: person.id }}>
                    <GitBranch className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Graph</span>
                  </Link>
                </Button>
              </div>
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

        {hasFamily && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Family &amp; Relationships</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <EntityLinkPills
                title="Parents"
                items={[...(person.father ?? []), ...(person.mother ?? [])]}
              />
              <EntityLinkPills title="Spouses" items={person.partners} />
              <EntityLinkPills title="Children" items={person.children} />
              <EntityLinkPills title="Siblings" items={person.siblings} />
              <EntityLinkPills
                title="Half-Siblings"
                items={[
                  ...(person.halfSiblingsSameFather ?? []),
                  ...(person.halfSiblingsSameMother ?? []),
                ]}
              />
            </CardContent>
          </Card>
        )}

        {person.events && person.events.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Events ({person.events.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EntityLinkPills title="Timeline Appearances" items={person.events} />
            </CardContent>
          </Card>
        )}

        <ReferencesCard references={person.references} />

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
    const coordsLabel = formatCoordinates(place.latitude, place.longitude)
    const mapUrl =
      typeof place.latitude === 'number' && typeof place.longitude === 'number'
        ? `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=9/${place.latitude}/${place.longitude}`
        : null

    return (
      <div className="space-y-4 pb-6">
        <PageHeader
          title={place.name}
          subtitle={place.featureType ? `Biblical Place · ${place.featureType}` : 'Biblical Place'}
          onBack={handleBack}
          backLabel="Back"
          actions={
            place.events && place.events.length > 0 ? (
              <div className="flex items-center gap-1.5">
                {coordsLabel && (
                  <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                    <Link to="/bible/map" search={{ place: place.id }}>
                      <MapPin className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Map</span>
                    </Link>
                  </Button>
                )}
                <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                  <Link to="/bible/graph" search={{ focus: place.id }}>
                    <GitBranch className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Graph</span>
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />

        {(coordsLabel || place.aliases?.length || place.peopleBorn?.length || place.peopleDied?.length) && (
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              {place.aliases && place.aliases.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Also known as:{' '}
                  <span className="font-medium text-foreground">{place.aliases.join(', ')}</span>
                </p>
              )}
              {coordsLabel && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span className="tabular-nums">{coordsLabel}</span>
                  </span>
                  {mapUrl && (
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-4"
                    >
                      <span>View on map</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
              <EntityLinkPills title="People Born Here" items={place.peopleBorn} />
              <EntityLinkPills title="People Who Died Here" items={place.peopleDied} />
            </CardContent>
          </Card>
        )}

        <DescriptionCard paragraphs={place.description} />

        {place.events && place.events.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Events Here ({place.events.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EntityLinkPills title="Timeline Events" items={place.events} />
            </CardContent>
          </Card>
        )}

        <ReferencesCard references={place.references} />
      </div>
    )
  }

  if (payload.type === 'events') {
    const ev = payload.data
    const dateLabel = formatEventStartDate(ev.startDate)
    const durationLabel = formatEventDuration(ev.duration)
    const eraId = getBiblicalEraForDate(ev.startDate)
    const era = BIBLICAL_ERAS.find((item) => item.id === eraId)

    return (
      <div className="space-y-4 pb-6">
        <PageHeader
          title={ev.name}
          subtitle={[dateLabel, era?.label, durationLabel].filter(Boolean).join(' · ') || 'Biblical Event'}
          onBack={handleBack}
          backLabel="Back"
          actions={
            <div className="flex items-center gap-1.5">
              {ev.locations && ev.locations.length > 0 && (
                <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                  <Link to="/bible/map" search={{ event: ev.id }}>
                    <MapPin className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Map</span>
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                <Link to="/bible/graph" search={{ focus: ev.id }}>
                  <GitBranch className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Graph</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
                <Link to="/bible/timeline" search={{ era: eraId, event: ev.id }}>
                  <Clock className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Timeline</span>
                </Link>
              </Button>
            </div>
          }
        />

        {(ev.participants?.length || ev.locations?.length || ev.groups?.length || ev.predecessor || ev.partOf) && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <EntityLinkPills title="Participants" items={ev.participants} />
              <EntityLinkPills title="Locations" items={ev.locations} />
              <EntityLinkPills title="People Groups" items={ev.groups} />
              {ev.partOf && <EntityLinkPills title="Part Of" items={[ev.partOf]} />}
              {ev.predecessor && (
                <EntityLinkPills title="Preceded By" items={[ev.predecessor]} />
              )}
            </CardContent>
          </Card>
        )}

        <ReferencesCard references={ev.references} />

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
      <PageHeader
        title={group.name}
        subtitle={`People Group · ${members.length} ${
          members.length === 1 ? 'member' : 'members'
        }`}
        onBack={handleBack}
        backLabel="Back"
        actions={
          <Button asChild variant="outline" size="sm" onClick={() => hapticTap()}>
            <Link to="/bible/graph" search={{ focus: group.id }}>
              <GitBranch className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Graph</span>
            </Link>
          </Button>
        }
      />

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
                    <User className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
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
    </div>
  )
}

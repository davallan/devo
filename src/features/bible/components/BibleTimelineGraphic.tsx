import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ApiDatasetEventSummary } from 'free-use-bible-api'
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronDown,
  Loader2,
  Mountain,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import {
  type BiblicalEra,
  type BiblicalEraId,
  formatEventDuration,
  formatVerseRefLabel,
} from '@/features/bible/lib/theographicApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

/** Any chronological jump at or above this threshold renders as an explicit break in the line. */
const TIME_BREAK_THRESHOLD_YEARS = 100
/** Vertical linear scale (px per year) for unbroken intervals below the break threshold. */
const VERTICAL_PX_PER_YEAR = 1.6
/** Sentinel threshold above which `yearSort` represents an undated event. */
const VALID_YEAR_LIMIT = 90000

export interface TimelineEventNode {
  event: ApiDatasetEventSummary
  eraId: Exclude<BiblicalEraId, 'all'>
  yearSort: number
  dateLabel: string | null
  isLandmark: boolean
}

export interface TimelineEraGroup {
  era: BiblicalEra
  items: TimelineEventNode[]
}

function getYearDelta(prevYear: number | undefined, nextYear: number | undefined): number {
  if (
    typeof prevYear !== 'number' ||
    typeof nextYear !== 'number' ||
    prevYear >= VALID_YEAR_LIMIT ||
    nextYear >= VALID_YEAR_LIMIT
  ) {
    return 0
  }
  return Math.max(0, nextYear - prevYear)
}

function formatLongYears(years: number): string {
  return `~${years.toLocaleString()} ${years === 1 ? 'year' : 'years'}`
}

function InlineEventPreview({
  eventId,
  onBeforeNavigate,
}: {
  eventId: string
  onBeforeNavigate?: () => void
}) {
  const { data: payload, isPending, isError } = useTheographicEntity('events', eventId, true)

  if (isPending) {
    return (
      <div
        role="status"
        aria-label="Loading event details"
        className="mt-1 space-y-3 border-t border-border/60 pt-3 text-left"
      >
        <div className="animate-pulse space-y-2.5">
          <div className="space-y-1.5">
            <div className="h-2.5 w-16 rounded bg-muted" />
            <div className="flex flex-wrap gap-1.5">
              <div className="h-6 w-16 rounded-full bg-muted/80" />
              <div className="h-6 w-20 rounded-full bg-muted/80" />
              <div className="h-6 w-14 rounded-full bg-muted/70" />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-14 rounded bg-muted" />
            <div className="flex flex-wrap gap-1.5">
              <div className="h-6 w-24 rounded-lg bg-muted/80" />
              <div className="h-6 w-20 rounded-lg bg-muted/70" />
            </div>
          </div>
          <div className="h-8 w-full rounded-md bg-muted/65" />
        </div>
      </div>
    )
  }

  if (isError || !payload || payload.type !== 'events') {
    return (
      <div className="mt-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        Connect once to cache full details for this event.
      </div>
    )
  }

  const ev = payload.data
  const durationLabel = formatEventDuration(ev.duration)

  return (
    <div className="animate-tab-enter mt-1 space-y-3 border-t border-border/60 pt-3 text-left">
      {durationLabel && (
        <p className="text-xs text-muted-foreground">
          Duration: <span className="font-medium text-foreground">{durationLabel}</span>
        </p>
      )}

      {ev.participants && ev.participants.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Participants
          </p>
          <div className="flex flex-wrap gap-1">
            {ev.participants.slice(0, 6).map((p) => (
              <Link
                key={p.id}
                to="/bible/graph/$type/$id"
                params={{ type: 'people', id: p.id }}
                onClick={(e) => {
                  e.stopPropagation()
                  hapticTap()
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <BibleEntityIcon type="people" className="h-3 w-3" />
                <span>{p.name ?? p.id}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {ev.locations && ev.locations.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Locations
          </p>
          <div className="flex flex-wrap gap-1">
            {ev.locations.slice(0, 5).map((loc) => (
              <Link
                key={loc.id}
                to="/bible/graph/$type/$id"
                params={{ type: 'places', id: loc.id }}
                onClick={(e) => {
                  e.stopPropagation()
                  hapticTap()
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <BibleEntityIcon type="places" className="h-3 w-3" />
                <span>{loc.name ?? loc.id}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {ev.references.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Passages
          </p>
          <div className="flex flex-wrap gap-1">
            {ev.references.slice(0, 4).map((ref, idx) => (
              <Link
                key={`${ref.book}:${ref.chapter}:${ref.verse}:${idx}`}
                to="/bible"
                search={{
                  book: ref.book,
                  chapter: ref.chapter,
                  verse: ref.verse,
                  ...(ref.endVerse && ref.endVerse > ref.verse ? { endVerse: ref.endVerse } : {}),
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  hapticTap()
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border/80 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-accent"
              >
                <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{formatVerseRefLabel(ref)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="pt-0.5">
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-8 w-full text-xs"
          onClick={(e) => {
            e.stopPropagation()
            hapticTap()
            onBeforeNavigate?.()
            window.scrollTo({ top: 0 })
          }}
        >
          <Link to="/bible/graph/$type/$id" params={{ type: 'events', id: ev.id }}>
            <span>Full event details</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  )
}

type TimelineSegment =
  | {
      kind: 'era-header'
      key: string
      era: BiblicalEra
      hasLineAbove: boolean
    }
  | {
      kind: 'time-span'
      key: string
      years: number
    }
  | {
      kind: 'time-break'
      key: string
      years: number
      contextLabel?: string
    }
  | {
      kind: 'event'
      key: string
      node: TimelineEventNode
      isRightDesktop: boolean
      isLast: boolean
    }

/**
 * Genuine transparent break in the vertical timeline spine using two parallel angled slashes (`//`).
 * Drawn per-segment so animated theme backgrounds remain completely visible through the gap.
 */
function TimelineSpineBreak({ years, contextLabel }: { years: number; contextLabel?: string }) {
  return (
    <div
      className="relative flex h-16 items-center pl-10 md:justify-center md:pl-0"
      aria-label={`Timeline break: ${formatLongYears(years)}${contextLabel ? `, ${contextLabel}` : ''}`}
    >
      {/* Broken vertical line SVG centered exactly on the meridian spine */}
      <svg
        width="24"
        height="64"
        viewBox="0 0 24 64"
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-0 -translate-x-1/2 md:left-1/2"
      >
        {/* Upper spine terminating right on the top diagonal slash */}
        <line
          x1="12"
          y1="0"
          x2="12"
          y2="24.5"
          stroke="var(--primary)"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <line
          x1="4.5"
          y1="28.25"
          x2="19.5"
          y2="20.75"
          stroke="var(--primary)"
          strokeOpacity="0.82"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        {/* Genuine transparent gap between y=24.5 and y=39.5 */}
        <line
          x1="4.5"
          y1="43.25"
          x2="19.5"
          y2="35.75"
          stroke="var(--primary)"
          strokeOpacity="0.82"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        {/* Lower spine resuming right from the bottom diagonal slash */}
        <line
          x1="12"
          y1="39.5"
          x2="12"
          y2="64"
          stroke="var(--primary)"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
      </svg>

      {/* Duration pill placed cleanly beside the break so the // symbol stays unobstructed */}
      <div className="md:absolute md:left-[calc(50%+18px)]">
        <span className="inline-flex flex-wrap items-center gap-x-1.5 rounded-full border border-dashed border-primary/40 bg-card/90 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground shadow-2xs backdrop-blur-xs">
          <span>{formatLongYears(years)}</span>
          {contextLabel && (
            <span className="text-[10px] font-normal text-primary/80">· {contextLabel}</span>
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * Proportional vertical time track connecting two events separated by < 100 years.
 * Height scales linearly with years elapsed and shows subtle decade tick marks along the spine.
 */
function TimelineTimeSpan({ years }: { years: number }) {
  const heightPx = Math.round(4 + years * VERTICAL_PX_PER_YEAR)
  const decadeCount = years >= 20 ? Math.min(9, Math.floor(years / 10)) : 0
  const showLabel = years >= 10

  return (
    <div
      className="relative flex items-center"
      style={{ height: `${heightPx}px` }}
      aria-hidden="true"
    >
      {/* Continuous spine segment matching the 1.5px stroke of TimelineSpineBreak */}
      <span className="pointer-events-none absolute bottom-0 left-4 top-0 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2" />

      {/* Proportional decade ticks along the vertical meridian */}
      {decadeCount > 0 &&
        Array.from({ length: decadeCount }, (_, idx) => {
          const pct = ((idx + 1) / (decadeCount + 1)) * 100
          return (
            <span
              key={idx}
              className="pointer-events-none absolute left-4 h-px w-2 -translate-x-1/2 bg-primary/40 md:left-1/2"
              style={{ top: `${pct}%` }}
            />
          )
        })}

      {/* Subtle elapsed-years readout positioned to the right of the spine */}
      {showLabel && (
        <span className="pointer-events-none absolute left-8 text-[10px] font-medium tabular-nums text-muted-foreground/80 md:left-[calc(50%+12px)]">
          +{years} {years === 1 ? 'yr' : 'yrs'}
        </span>
      )}
    </div>
  )
}

interface BibleTimelineGraphicProps {
  groups: readonly TimelineEraGroup[]
  /** Optional semantic match scores (0–1) by eventId to display relevance badges on cards. */
  matchScores?: ReadonlyMap<string, number>
  /** Optional event ID to auto-expand and smoothly scroll into view (e.g. from Scripture or search). */
  focusEventId?: string
  /** When true, skips auto-scrolling to `focusEventId` because a saved back-navigation scroll position is being restored. */
  skipFocusAutoScroll?: boolean
  /** Optional previously expanded event IDs restored on back navigation. */
  initialExpandedIds?: readonly string[]
  /** Called whenever the set of expanded event IDs changes so the page can persist them for back navigation. */
  onExpandedIdsChange?: (ids: string[]) => void
  /** Called right before navigating away from the timeline so scroll/UI state can be persisted. */
  onBeforeNavigate?: () => void
}

/**
 * Ghost/skeleton placeholder matching the responsive timeline spine geometry
 * while semantic results are computed so entries never shift or jump mid-display.
 */
export function SemanticTimelineSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      <div className="flex items-center gap-2 px-0.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
        <span>{label}</span>
      </div>

      <div aria-hidden="true" className="relative flex flex-col">
        {Array.from({ length: 4 }, (_, idx) => {
          const isRightDesktop = idx % 2 === 1
          const isLast = idx === 3
          return (
            <div
              key={idx}
              className={cn(
                'relative flex items-start py-2 pl-10 md:pl-0',
                isRightDesktop ? 'md:justify-end' : 'md:justify-start',
              )}
            >
              <span
                className={cn(
                  'pointer-events-none absolute left-4 top-0 w-[1.5px] -translate-x-1/2 bg-border md:left-1/2',
                  isLast ? 'h-[28px]' : 'bottom-0',
                )}
              />
              <span className="absolute left-4 top-[28px] z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-border bg-card md:left-1/2" />
              <div className="w-full md:w-[46%]">
                <div
                  className={cn(
                    'flex animate-pulse flex-col space-y-2 px-3 py-2.5 sm:px-3.5',
                    !isRightDesktop && 'md:items-end',
                  )}
                >
                  <div className="h-4 w-4/5 rounded bg-muted" />
                  <div className="h-3 w-16 rounded bg-muted/75" />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Responsive, time-scaled graphical Bible timeline with a left meridian spine on mobile (`< md`)
 * and an alternating left/right editorial spine on desktop (`md:`+). Vertical spacing scales
 * linearly with elapsed years (< 100 yrs), while multi-century jumps render as transparent
 * double-slash breaks (`//`) directly in the timeline spine.
 */
export function BibleTimelineGraphic({
  groups,
  matchScores,
  focusEventId,
  skipFocusAutoScroll = false,
  initialExpandedIds,
  onExpandedIdsChange,
  onBeforeNavigate,
}: BibleTimelineGraphicProps) {
  const [expandedEventIds, setExpandedEventIds] = useState<ReadonlySet<string>>(() => {
    const initial = new Set<string>(initialExpandedIds ?? [])
    if (focusEventId && !skipFocusAutoScroll) {
      initial.add(focusEventId)
    }
    return initial
  })
  const [openedEventIds, setOpenedEventIds] = useState<ReadonlySet<string>>(() => {
    const initial = new Set<string>(initialExpandedIds ?? [])
    if (focusEventId && !skipFocusAutoScroll) {
      initial.add(focusEventId)
    }
    return initial
  })
  const [prevFocusEventId, setPrevFocusEventId] = useState<string | undefined>(focusEventId)
  if (focusEventId !== prevFocusEventId) {
    setPrevFocusEventId(focusEventId)
    if (focusEventId && !skipFocusAutoScroll) {
      if (!expandedEventIds.has(focusEventId)) {
        const nextExpanded = new Set(expandedEventIds)
        nextExpanded.add(focusEventId)
        setExpandedEventIds(nextExpanded)
      }
      if (!openedEventIds.has(focusEventId)) {
        const nextOpened = new Set(openedEventIds)
        nextOpened.add(focusEventId)
        setOpenedEventIds(nextOpened)
      }
    }
  }

  const containerRef = useRef<HTMLDivElement | null>(null)
  const lastScrolledFocusRef = useRef<string | null>(skipFocusAutoScroll ? (focusEventId ?? null) : null)

  const toggleEvent = (id: string) => {
    hapticTap()
    setExpandedEventIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
    setOpenedEventIds((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }

  useEffect(() => {
    onExpandedIdsChange?.(Array.from(expandedEventIds))
  }, [expandedEventIds, onExpandedIdsChange])

  const segments = useMemo<TimelineSegment[]>(() => {
    const out: TimelineSegment[] = []
    let eventOrder = 0
    let prevEvent: TimelineEventNode | null = null
    let prevEraId: Exclude<BiblicalEraId, 'all'> | null = null

    const totalEvents = groups.reduce((sum, g) => sum + g.items.length, 0)

    for (let groupIdx = 0; groupIdx < groups.length; groupIdx++) {
      const { era, items } = groups[groupIdx]!
      if (items.length === 0) continue

      const firstItem = items[0]!

      // Insert inter-era time span or explicit line break before the new era banner
      if (prevEvent) {
        const interGap = getYearDelta(prevEvent.yearSort, firstItem.yearSort)
        if (interGap >= TIME_BREAK_THRESHOLD_YEARS) {
          const isIntertestamental = prevEraId === 'exile-return' && era.id === 'life-of-jesus'
          out.push({
            kind: 'time-break',
            key: `inter-break-${era.id}`,
            years: interGap,
            contextLabel: isIntertestamental ? 'Intertestamental' : undefined,
          })
        } else if (interGap > 0) {
          out.push({
            kind: 'time-span',
            key: `inter-span-${era.id}`,
            years: interGap,
          })
        }
      }

      out.push({
        kind: 'era-header',
        key: `era-${era.id}`,
        era,
        hasLineAbove: groupIdx > 0,
      })

      for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
        const node = items[itemIdx]!
        if (itemIdx > 0) {
          const intraGap = getYearDelta(items[itemIdx - 1]!.yearSort, node.yearSort)
          if (intraGap >= TIME_BREAK_THRESHOLD_YEARS) {
            out.push({
              kind: 'time-break',
              key: `break-${node.event.id}`,
              years: intraGap,
            })
          } else if (intraGap > 0) {
            out.push({
              kind: 'time-span',
              key: `span-${node.event.id}`,
              years: intraGap,
            })
          }
        }

        const isLast = eventOrder === totalEvents - 1
        out.push({
          kind: 'event',
          key: `event-${node.event.id}`,
          node,
          isRightDesktop: eventOrder % 2 === 1,
          isLast,
        })

        eventOrder++
        prevEvent = node
        prevEraId = era.id
      }
    }

    return out
  }, [groups])

  useEffect(() => {
    if (!focusEventId || skipFocusAutoScroll) {
      if (!focusEventId) lastScrolledFocusRef.current = null
      return
    }
    if (lastScrolledFocusRef.current === focusEventId) return
    const container = containerRef.current
    if (!container) return
    const findTarget = () =>
      container.querySelector<HTMLElement>(
        `[data-timeline-event-id="${CSS.escape(focusEventId)}"]`,
      )
    if (!findTarget()) return

    let raf1 = 0
    let raf2 = 0
    let followUpTimer = 0
    let cancelled = false

    // Wait past TanStack Router's scrollRestoration & lockBodyScroll release before scrolling
    const initialTimer = window.setTimeout(() => {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (cancelled) return
          const target = findTarget()
          if (!target) return
          lastScrolledFocusRef.current = focusEventId
          const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          target.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
          })

          // Gentle follow-up once the expanded card finishes its 240ms height transition
          followUpTimer = window.setTimeout(() => {
            if (cancelled) return
            const settled = findTarget()
            if (!settled) return
            const rect = settled.getBoundingClientRect()
            const vh = window.innerHeight
            if (rect.top < 72 || rect.bottom > vh - 48) {
              settled.scrollIntoView({
                behavior: reducedMotion ? 'auto' : 'smooth',
                block: 'center',
              })
            }
          }, 320)
        })
      })
    }, 60)

    return () => {
      cancelled = true
      window.clearTimeout(initialTimer)
      window.clearTimeout(followUpTimer)
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [focusEventId, skipFocusAutoScroll, segments.length])

  return (
    <div ref={containerRef} className="relative flex flex-col pb-4">
      {segments.map((seg) => {
        if (seg.kind === 'time-break') {
          return (
            <TimelineSpineBreak
              key={seg.key}
              years={seg.years}
              contextLabel={seg.contextLabel}
            />
          )
        }

        if (seg.kind === 'time-span') {
          return <TimelineTimeSpan key={seg.key} years={seg.years} />
        }

        if (seg.kind === 'era-header') {
          return (
            <div
              key={seg.key}
              className={cn(
                'relative flex items-center gap-3 pb-6 md:justify-center',
                seg.hasLineAbove ? 'pt-4' : 'pt-1',
              )}
            >
              {/* Local spine segment seamlessly connecting into/out of the era milestone banner */}
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute bottom-0 left-4 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2',
                  seg.hasLineAbove ? 'top-0' : 'top-7',
                )}
              />

              <span
                aria-hidden="true"
                className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-card text-primary shadow-xs md:hidden"
              >
                <Calendar className="h-3.5 w-3.5" />
              </span>
              <div className="relative z-10 inline-flex flex-col items-start gap-0.5 rounded-2xl border border-primary/35 bg-card px-5 py-2.5 shadow-xs sm:px-6 md:items-center md:text-center">
                <h2 className="font-serif text-sm font-semibold leading-snug text-foreground sm:text-base">
                  {seg.era.label}
                </h2>
                <span className="text-[11px] font-medium text-primary/85">
                  {seg.era.rangeLabel}
                </span>
              </div>
            </div>
          )
        }

        const { node, isRightDesktop, isLast } = seg
        const isExpanded = expandedEventIds.has(node.event.id)
        const hasOpened = openedEventIds.has(node.event.id)
        const matchScore = matchScores?.get(node.event.id)
        const hasMetaRow = Boolean(node.dateLabel || node.isLandmark || matchScore !== undefined)

        return (
          <div
            key={seg.key}
            data-timeline-event-id={node.event.id}
            className={cn(
              'relative flex scroll-mt-24 items-start py-1 pl-10 md:pl-0',
              isRightDesktop ? 'md:justify-end' : 'md:justify-start',
            )}
          >
            {/* Per-row vertical spine segment (terminates at node center on final event) */}
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute left-4 top-0 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2',
                isLast ? 'h-[24px]' : 'bottom-0',
              )}
            />

            {/* Horizontal connector stem linking meridian spine to entry */}
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute top-[24px] z-0 h-px -translate-y-1/2 bg-primary/25',
                'left-4 w-6',
                isRightDesktop ? 'md:left-1/2 md:w-[4%]' : 'md:left-auto md:right-1/2 md:w-[4%]',
              )}
            />

            {/* Meridian Node Dot */}
            <span
              aria-hidden="true"
              className={cn(
                'absolute left-4 top-[24px] z-10 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:left-1/2',
                node.isLandmark
                  ? 'h-3.5 w-3.5 border-2 border-primary bg-card ring-4 ring-primary/15'
                  : 'h-2.5 w-2.5 border-2 border-primary/70 bg-card',
                isExpanded && 'scale-125 bg-primary',
              )}
            />

            {/* Timeline Entry — clean unboxed typography until expanded into a card */}
            <div className="w-full md:w-[46%]">
              <div
                className={cn(
                  'rounded-xl border transition-[background-color,border-color,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                  isExpanded
                    ? 'border-primary/40 bg-card/95 shadow-sm backdrop-blur-xs'
                    : 'border-transparent bg-transparent',
                )}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleEvent(node.event.id)}
                  className={cn(
                    'group block w-full cursor-pointer rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5',
                    !isRightDesktop && 'md:text-right',
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div
                      className={cn(
                        'flex items-start transition-[gap] duration-200 motion-reduce:transition-none',
                        isExpanded ? 'gap-1.5' : 'gap-0',
                        !isRightDesktop && 'md:flex-row-reverse',
                      )}
                    >
                      <p className="font-serif text-[15px] font-semibold leading-snug text-foreground transition-colors duration-150 group-hover:text-primary sm:text-[17px]">
                        {node.event.name}
                      </p>
                      <ChevronDown
                        aria-hidden="true"
                        className={cn(
                          'mt-[3px] h-4 shrink-0 text-primary transition-[opacity,transform,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:mt-[4px]',
                          isExpanded ? 'w-4 rotate-180 opacity-100' : 'w-0 opacity-0',
                        )}
                      />
                    </div>
                    {hasMetaRow && (
                      <div
                        className={cn(
                          'flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground',
                          !isRightDesktop && 'md:justify-end',
                        )}
                      >
                        {node.dateLabel && (
                          <span className="font-medium tabular-nums text-foreground/75">
                            {node.dateLabel}
                          </span>
                        )}
                        {node.isLandmark && (
                          <span
                            title="Landmark event"
                            className="inline-flex items-center text-primary/80"
                          >
                            <Mountain className="h-3 w-3" aria-hidden="true" />
                            <span className="sr-only">Landmark</span>
                          </span>
                        )}
                        {matchScore !== undefined && (
                          <Badge
                            variant="outline"
                            className="border-primary/30 bg-primary/5 px-1.5 py-0 text-[10px] font-medium tabular-nums text-primary/90"
                          >
                            {Math.round(matchScore * 100)}% match
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                </button>

                <div
                  aria-hidden={!isExpanded}
                  inert={!isExpanded}
                  className={cn(
                    'timeline-card-expand grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                    isExpanded
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'pointer-events-none grid-rows-[0fr] opacity-0',
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div
                      className={cn(
                        'px-3 pb-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:px-3.5 sm:pb-3.5',
                        isExpanded ? 'translate-y-0' : '-translate-y-1.5',
                      )}
                    >
                      {hasOpened && (
                        <InlineEventPreview
                          eventId={node.event.id}
                          onBeforeNavigate={onBeforeNavigate}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

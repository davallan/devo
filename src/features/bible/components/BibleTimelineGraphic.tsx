import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ApiDatasetEventSummary } from 'free-use-bible-api'
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import {
  BIBLICAL_ERAS,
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
/** Virtual year-width assigned to an internal break inside the horizontal SVG constellation. */
const RIBBON_BREAK_VIRTUAL_YEARS = 24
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

interface EraConstellationRibbonProps {
  allEvents: readonly TimelineEventNode[]
  filteredIds: ReadonlySet<string>
  selectedEra: BiblicalEraId
  onSelectEra: (era: BiblicalEraId) => void
  /** Optional semantic relevance scores (0–1) by eventId to highlight thematic clusters across history. */
  matchScores?: ReadonlyMap<string, number>
  /** Optional compact control (e.g. Landmarks / All toggle) rendered alongside the scale legend. */
  footerAction?: ReactNode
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

function formatCompactYears(years: number): string {
  return `~${years.toLocaleString()}y`
}

function formatLongYears(years: number): string {
  return `~${years.toLocaleString()} ${years === 1 ? 'year' : 'years'}`
}

/**
 * Interactive, time-scaled SVG narrative constellation spanning all 8 biblical eras.
 * Band widths and event positions reflect real chronological passage of time, while
 * multi-century gaps (100+ years) collapse into explicit double-slash axis breaks (`//`).
 */
export function EraConstellationRibbon({
  allEvents,
  filteredIds,
  selectedEra,
  onSelectEra,
  matchScores,
  footerAction,
}: EraConstellationRibbonProps) {
  const hasSemanticOverlay = Boolean(matchScores && matchScores.size > 0)
  const activeEraObj =
    selectedEra === 'all' ? null : (BIBLICAL_ERAS.find((e) => e.id === selectedEra) ?? null)

  const layout = useMemo(() => {
    const byEra = new Map<Exclude<BiblicalEraId, 'all'>, TimelineEventNode[]>()
    for (const era of BIBLICAL_ERAS) {
      byEra.set(era.id, [])
    }
    for (const node of allEvents) {
      byEra.get(node.eraId)?.push(node)
    }

    let minScore = Infinity
    let maxScore = -Infinity
    if (matchScores && matchScores.size > 0) {
      for (const score of matchScores.values()) {
        if (score < minScore) minScore = score
        if (score > maxScore) maxScore = score
      }
    }
    const scoreSpan = Math.max(0.05, maxScore - minScore)

    const interEraNormalGap = 0
    const interEraBreakGap = 36
    let cursorX = 0

    const interEraConnectors: Array<{
      key: string
      xStart: number
      xEnd: number
      gapYears: number
      isBreak: boolean
    }> = []

    const eras = BIBLICAL_ERAS.map((era, eraIdx) => {
      const nodes = byEra.get(era.id) ?? []
      const prevNodes = eraIdx > 0 ? (byEra.get(BIBLICAL_ERAS[eraIdx - 1]!.id) ?? []) : []
      const prevLastYear = prevNodes[prevNodes.length - 1]?.yearSort
      const firstYear = nodes[0]?.yearSort
      const interGapYears = eraIdx > 0 ? getYearDelta(prevLastYear, firstYear) : 0
      const hasInterBreak = interGapYears >= TIME_BREAK_THRESHOLD_YEARS

      if (eraIdx > 0) {
        const gapWidth = hasInterBreak ? interEraBreakGap : interEraNormalGap
        interEraConnectors.push({
          key: `${BIBLICAL_ERAS[eraIdx - 1]!.id}-${era.id}`,
          xStart: cursorX,
          xEnd: cursorX + gapWidth,
          gapYears: interGapYears,
          isBreak: hasInterBreak,
        })
        cursorX += gapWidth
      }

      const matchedCount = nodes.reduce((count, n) => {
        if (hasSemanticOverlay) {
          return count + (matchScores?.has(n.event.id) ? 1 : 0)
        }
        return count + (filteredIds.has(n.event.id) ? 1 : 0)
      }, 0)

      // Build broken-time cumulative positions inside this era
      const cumPositions: number[] = []
      const internalBreaks: Array<{ posMid: number; years: number }> = []
      let cum = 0

      for (let i = 0; i < nodes.length; i++) {
        if (i > 0) {
          const delta = getYearDelta(nodes[i - 1]!.yearSort, nodes[i]!.yearSort)
          if (delta >= TIME_BREAK_THRESHOLD_YEARS) {
            internalBreaks.push({
              posMid: cum + RIBBON_BREAK_VIRTUAL_YEARS / 2,
              years: delta,
            })
            cum += RIBBON_BREAK_VIRTUAL_YEARS
          } else {
            // Give same-year events a tiny spacing bump so clustered events stay distinct
            cum += delta === 0 ? 0.6 : delta
          }
        }
        cumPositions.push(cum)
      }

      const totalCum = Math.max(1, cum)
      // Era band width scales smoothly with compressed active time while giving every label clean breathing room
      const minLabelWidth = Math.ceil(era.shortLabel.length * 6.4 + 16)
      const width = Math.round(
        Math.max(76, minLabelWidth, 46 + Math.sqrt(Math.max(12, totalCum)) * 4),
      )
      const x0 = cursorX
      cursorX += width

      const innerPad = 12
      const innerSpan = Math.max(1, width - innerPad * 2)

      // Compute broken horizontal meridian segments inside this era (splitting cleanly at internal breaks)
      const internalBreakXs = internalBreaks.map((brk) => ({
        x: x0 + innerPad + (brk.posMid / totalCum) * innerSpan,
        years: brk.years,
      }))

      const meridianSegments: Array<{ x1: number; x2: number }> = []
      let segStart = x0
      for (const brk of internalBreakXs) {
        if (brk.x - 4.5 > segStart) {
          meridianSegments.push({ x1: segStart, x2: brk.x - 4.5 })
        }
        segStart = brk.x + 4.5
      }
      if (x0 + width > segStart) {
        meridianSegments.push({ x1: segStart, x2: x0 + width })
      }

      // Deterministic lightweight y-jitter so same-year bursts form a legible constellation
      const plotted = nodes.map((node, i) => {
        const frac = nodes.length <= 1 ? 0.5 : (cumPositions[i] ?? 0) / totalCum
        const cx = x0 + innerPad + frac * innerSpan
        const wave = Math.sin((i + 1) * 2.35 + eraIdx * 1.1)
        const yOffset = node.isLandmark ? wave * 8.5 : wave * 15
        const semanticScore = matchScores?.get(node.event.id)
        const semanticNorm =
          semanticScore !== undefined ? (semanticScore - minScore) / scoreSpan : null
        const baseRadius = node.isLandmark
          ? Math.min(4, 2.3 + Math.log2(Math.max(2, node.event.numberOfReferences)) * 0.42)
          : 1.4
        const radius =
          semanticNorm !== null ? 2.5 + semanticNorm * 2.1 : baseRadius
        return {
          id: node.event.id,
          cx,
          yOffset,
          radius,
          isLandmark: node.isLandmark,
          isMatched: hasSemanticOverlay
            ? semanticScore !== undefined
            : filteredIds.has(node.event.id),
          semanticNorm,
        }
      })

      return {
        era,
        x0,
        width,
        count: nodes.length,
        matchedCount,
        plotted,
        internalBreakXs,
        meridianSegments,
      }
    })

    return {
      eras,
      interEraConnectors,
      totalWidth: cursorX,
    }
  }, [allEvents, filteredIds, hasSemanticOverlay, matchScores])

  const svgHeight = 92
  const centerY = 38

  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const [scrollEdges, setScrollEdges] = useState({ canLeft: false, canRight: false })

  const updateScrollEdges = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    const maxScroll = el.scrollWidth - el.clientWidth
    const canLeft = el.scrollLeft > 2
    const canRight = maxScroll - el.scrollLeft > 2
    setScrollEdges((prev) =>
      prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight },
    )
  }, [])

  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return
    const rafId = window.requestAnimationFrame(updateScrollEdges)
    el.addEventListener('scroll', updateScrollEdges, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollEdges) : null
    ro?.observe(el)
    return () => {
      window.cancelAnimationFrame(rafId)
      el.removeEventListener('scroll', updateScrollEdges)
      ro?.disconnect()
    }
  }, [updateScrollEdges, layout.totalWidth])

  // Gently bring the selected era band into view when selected from era filter chips
  useEffect(() => {
    if (selectedEra === 'all') return
    const el = scrollContainerRef.current
    if (!el || el.scrollWidth <= el.clientWidth + 2) return
    const targetEra = layout.eras.find((e) => e.era.id === selectedEra)
    if (!targetEra) return

    const scale = el.scrollWidth / Math.max(1, layout.totalWidth)
    const bandLeft = targetEra.x0 * scale
    const bandRight = (targetEra.x0 + targetEra.width) * scale
    const viewLeft = el.scrollLeft
    const viewRight = viewLeft + el.clientWidth

    if (bandLeft < viewLeft + 24 || bandRight > viewRight - 24) {
      const bandCenter = (bandLeft + bandRight) / 2
      const nextLeft = Math.max(0, bandCenter - el.clientWidth / 2)
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      el.scrollTo({ left: nextLeft, behavior: reducedMotion ? 'auto' : 'smooth' })
    }
  }, [selectedEra, layout.eras, layout.totalWidth])

  const scrollTimelineBy = (direction: -1 | 1) => {
    const el = scrollContainerRef.current
    if (!el) return
    hapticTap()
    const step = Math.max(180, Math.round(el.clientWidth * 0.65))
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: direction * step, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  return (
    <Card className="overflow-hidden bg-card/90">
      <CardContent className="space-y-2 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="text-xs font-medium text-foreground">Story of Scripture</span>
          </div>
          {activeEraObj ? (
            <button
              type="button"
              onClick={() => onSelectEra('all')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{activeEraObj.shortLabel}</span>
              <X className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
            </button>
          ) : (
            <span className="text-[11px] text-muted-foreground">Tap an era to focus</span>
          )}
        </div>

        <div className="relative -mx-3 sm:mx-0">
          <div
            ref={scrollContainerRef}
            className="overflow-x-auto overscroll-x-contain touch-pan-x border-y border-border/60 sm:border-x"
          >
            <div style={{ minWidth: `${layout.totalWidth}px` }} className="w-full">
              <svg
                viewBox={`0 0 ${layout.totalWidth} ${svgHeight}`}
                className="block h-auto w-full select-none"
                role="group"
                aria-label="Time-scaled graphical overview of biblical events across 8 eras with axis breaks for multi-century gaps"
              >
                {layout.eras.map((stat) => {
                  const isSelected = selectedEra === stat.era.id
                  const isZeroSemanticEra = hasSemanticOverlay && stat.matchedCount === 0
                  const isDimmed = (selectedEra !== 'all' && !isSelected) || isZeroSemanticEra

                  return (
                    <g
                      key={stat.era.id}
                      className="cursor-pointer outline-none focus-visible:[&>rect.era-hit]:stroke-[var(--ring)] focus-visible:[&>rect.era-hit]:stroke-2 focus-visible:[&>rect.era-hit]:[stroke-opacity:1]"
                      role="button"
                      tabIndex={0}
                      aria-label={`${stat.era.label} (${stat.matchedCount} events)`}
                      aria-pressed={isSelected}
                      onClick={() => onSelectEra(isSelected ? 'all' : stat.era.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectEra(isSelected ? 'all' : stat.era.id)
                        }
                      }}
                    >
                      {/* Sharp, flush era band (no corner radii) */}
                      <rect
                        className="era-hit"
                        x={stat.x0}
                        y={0}
                        width={stat.width}
                        height={svgHeight}
                        fill={isSelected ? 'var(--primary)' : 'currentColor'}
                        fillOpacity={isSelected ? 0.1 : 0}
                        stroke="transparent"
                        strokeOpacity={0}
                      />

                      {/* Crisp top accent bar on selected era */}
                      {isSelected && (
                        <rect
                          x={stat.x0}
                          y={0}
                          width={stat.width}
                          height={2.5}
                          fill="var(--primary)"
                        />
                      )}

                      {/* Era meridian line broken cleanly across internal 100+ year jumps */}
                      {stat.meridianSegments.map((seg, segIdx) => (
                        <line
                          key={segIdx}
                          x1={seg.x1}
                          y1={centerY}
                          x2={seg.x2}
                          y2={centerY}
                          stroke="var(--primary)"
                          strokeOpacity={isSelected ? 0.65 : isDimmed ? 0.15 : 0.35}
                          strokeWidth={isSelected ? 1.6 : 1.25}
                        />
                      ))}

                      {/* Miniature internal break marks (//) for multi-century gaps inside an era */}
                      {stat.internalBreakXs.map((brk, brkIdx) => (
                        <g key={brkIdx} aria-hidden="true">
                          <line
                            x1={brk.x - 4.5}
                            y1={centerY + 4.5}
                            x2={brk.x - 1.5}
                            y2={centerY - 4.5}
                            stroke="var(--primary)"
                            strokeOpacity={isDimmed ? 0.2 : 0.65}
                            strokeWidth="1.25"
                            strokeLinecap="round"
                          />
                          <line
                            x1={brk.x + 1.5}
                            y1={centerY + 4.5}
                            x2={brk.x + 4.5}
                            y2={centerY - 4.5}
                            stroke="var(--primary)"
                            strokeOpacity={isDimmed ? 0.2 : 0.65}
                            strokeWidth="1.25"
                            strokeLinecap="round"
                          />
                        </g>
                      ))}

                      {/* Time-positioned event constellation dots */}
                      {stat.plotted.map((dot) => (
                        <g key={dot.id}>
                          {dot.semanticNorm !== null && dot.semanticNorm >= 0.6 && !isDimmed && (
                            <circle
                              cx={dot.cx}
                              cy={centerY + dot.yOffset}
                              r={dot.radius + 2.4}
                              fill="var(--primary)"
                              fillOpacity={0.2}
                            />
                          )}
                          <circle
                            cx={dot.cx}
                            cy={centerY + dot.yOffset}
                            r={dot.radius}
                            fill="var(--primary)"
                            fillOpacity={
                              !dot.isMatched
                                ? 0.07
                                : isDimmed
                                  ? 0.22
                                  : dot.semanticNorm !== null
                                    ? 0.68 + dot.semanticNorm * 0.32
                                    : dot.isLandmark
                                      ? 0.88
                                      : 0.36
                            }
                          />
                        </g>
                      ))}

                      {/* Era short label + count */}
                      <text
                        x={stat.x0 + stat.width / 2}
                        y={72}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={isSelected ? '600' : '500'}
                        fill={isSelected ? 'var(--primary)' : 'currentColor'}
                        fillOpacity={isDimmed ? 0.45 : 0.9}
                      >
                        {stat.era.shortLabel}
                      </text>
                      <text
                        x={stat.x0 + stat.width / 2}
                        y={84}
                        textAnchor="middle"
                        fontSize="8.5"
                        fill="currentColor"
                        fillOpacity={isDimmed ? 0.3 : 0.55}
                      >
                        {stat.matchedCount}
                      </text>
                    </g>
                  )
                })}

                {/* Hairline vertical section dividers & explicit inter-era axis breaks */}
                {layout.interEraConnectors.map((conn) => {
                  const midX = (conn.xStart + conn.xEnd) / 2
                  if (!conn.isBreak) {
                    return (
                      <line
                        key={conn.key}
                        x1={conn.xStart}
                        y1={0}
                        x2={conn.xStart}
                        y2={svgHeight}
                        stroke="currentColor"
                        strokeOpacity="0.12"
                        strokeWidth="1"
                      />
                    )
                  }
                  return (
                    <g key={conn.key} aria-hidden="true">
                      <line
                        x1={conn.xStart}
                        y1={0}
                        x2={conn.xStart}
                        y2={svgHeight}
                        stroke="currentColor"
                        strokeOpacity="0.12"
                        strokeWidth="1"
                      />
                      <line
                        x1={conn.xEnd}
                        y1={0}
                        x2={conn.xEnd}
                        y2={svgHeight}
                        stroke="currentColor"
                        strokeOpacity="0.12"
                        strokeWidth="1"
                      />
                      <line
                        x1={conn.xStart}
                        y1={centerY}
                        x2={midX - 5}
                        y2={centerY}
                        stroke="var(--primary)"
                        strokeOpacity="0.35"
                        strokeWidth="1.25"
                      />
                      <line
                        x1={midX + 5}
                        y1={centerY}
                        x2={conn.xEnd}
                        y2={centerY}
                        stroke="var(--primary)"
                        strokeOpacity="0.35"
                        strokeWidth="1.25"
                      />
                      {/* Parallel diagonal break slashes (//) */}
                      <line
                        x1={midX - 7.5}
                        y1={centerY + 7}
                        x2={midX - 2}
                        y2={centerY - 7}
                        stroke="var(--primary)"
                        strokeOpacity="0.82"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <line
                        x1={midX + 2}
                        y1={centerY + 7}
                        x2={midX + 7.5}
                        y2={centerY - 7}
                        stroke="var(--primary)"
                        strokeOpacity="0.82"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <text
                        x={midX}
                        y={centerY + 20}
                        textAnchor="middle"
                        fontSize="8"
                        fill="currentColor"
                        fillOpacity="0.58"
                      >
                        {formatCompactYears(conn.gapYears)}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          </div>
          {/* Left edge fade + scroll button when scrolled right */}
          <div
            aria-hidden={!scrollEdges.canLeft}
            className={cn(
              'pointer-events-none absolute inset-y-px left-0 flex items-center bg-linear-to-r from-card via-card/80 to-transparent pl-1.5 pr-4 transition-opacity duration-200 motion-reduce:transition-none',
              scrollEdges.canLeft ? 'opacity-100' : 'opacity-0',
            )}
          >
            <button
              type="button"
              tabIndex={scrollEdges.canLeft ? 0 : -1}
              aria-label="Scroll timeline left"
              onClick={() => scrollTimelineBy(-1)}
              className={cn(
                'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-xs backdrop-blur-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                scrollEdges.canLeft ? 'pointer-events-auto' : 'pointer-events-none',
              )}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Right edge fade + scroll button when more eras extend right */}
          <div
            aria-hidden={!scrollEdges.canRight}
            className={cn(
              'pointer-events-none absolute inset-y-px right-0 flex items-center bg-linear-to-l from-card via-card/80 to-transparent pl-4 pr-1.5 transition-opacity duration-200 motion-reduce:transition-none',
              scrollEdges.canRight ? 'opacity-100' : 'opacity-0',
            )}
          >
            <button
              type="button"
              tabIndex={scrollEdges.canRight ? 0 : -1}
              aria-label="Scroll timeline right"
              onClick={() => scrollTimelineBy(1)}
              className={cn(
                'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-xs backdrop-blur-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                scrollEdges.canRight ? 'pointer-events-auto' : 'pointer-events-none',
              )}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Concise visual scale key + optional density control */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 rounded-full bg-primary/50"
                aria-hidden="true"
              />
              <span>Scaled to years</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <svg
                width="14"
                height="12"
                viewBox="0 0 14 12"
                className="shrink-0 text-primary"
                aria-hidden="true"
              >
                <line
                  x1="2.5"
                  y1="10.5"
                  x2="6.5"
                  y2="1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <line
                  x1="7.5"
                  y1="10.5"
                  x2="11.5"
                  y2="1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <span>{TIME_BREAK_THRESHOLD_YEARS}+ yr break</span>
            </span>
          </div>
          {footerAction && <div className="shrink-0">{footerAction}</div>}
        </div>
      </CardContent>
    </Card>
  )
}

function InlineEventPreview({ eventId }: { eventId: string }) {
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
                  window.scrollTo({ top: 0 })
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <User className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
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
                  window.scrollTo({ top: 0 })
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-border/80 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <MapPin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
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
                  window.scrollTo({ top: 0 })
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
            window.scrollTo({ top: 0 })
          }}
        >
          <Link to="/bible/graph/$type/$id" params={{ type: 'events', id: ev.id }}>
            <span>Open full event page</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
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
      count: number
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
}

/**
 * Ghost/skeleton placeholder matching the responsive timeline spine geometry
 * while semantic results are computed so cards never shift or jump mid-display.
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
                <div className="animate-pulse space-y-2.5 rounded-xl border border-border/80 bg-card/90 p-3.5 sm:p-4">
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-14 rounded-full bg-muted" />
                    <div className="h-4 w-16 rounded-full bg-muted/70" />
                  </div>
                  <div className="h-4 w-4/5 rounded bg-muted" />
                  <div className="h-3 w-20 rounded bg-muted/70" />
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
export function BibleTimelineGraphic({ groups, matchScores }: BibleTimelineGraphicProps) {
  const [expandedEventIds, setExpandedEventIds] = useState<ReadonlySet<string>>(() => new Set())
  const [openedEventIds, setOpenedEventIds] = useState<ReadonlySet<string>>(() => new Set())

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
        count: items.length,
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

  return (
    <div className="relative flex flex-col pb-4">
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
                'relative flex items-center gap-3 pb-3 md:justify-center',
                seg.hasLineAbove ? 'pt-3' : 'pt-1',
              )}
            >
              {/* Local spine segment entering/leaving the era milestone banner */}
              {seg.hasLineAbove && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-0 h-1/2 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2"
                />
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-4 h-1/2 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2"
              />

              <span
                aria-hidden="true"
                className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-card text-primary shadow-xs md:hidden"
              >
                <Calendar className="h-3.5 w-3.5" />
              </span>
              <div className="relative z-10 inline-flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 rounded-full border border-primary/35 bg-card px-4 py-1.5 shadow-xs">
                <h2 className="font-serif text-sm font-semibold text-foreground sm:text-base">
                  {seg.era.label}
                </h2>
                <span className="text-[11px] font-medium text-primary/85">
                  {seg.era.rangeLabel}
                </span>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  · {seg.count}
                </span>
              </div>
            </div>
          )
        }

        const { node, isRightDesktop, isLast } = seg
        const isExpanded = expandedEventIds.has(node.event.id)
        const hasOpened = openedEventIds.has(node.event.id)
        const matchScore = matchScores?.get(node.event.id)
        // Visual magnitude bars (1–5) derived logarithmically from Scripture references
        const magnitudeBars = Math.min(
          5,
          Math.max(1, Math.round(Math.log2(node.event.numberOfReferences + 1))),
        )

        return (
          <div
            key={seg.key}
            className={cn(
              'relative flex items-start py-1.5 pl-10 md:pl-0',
              isRightDesktop ? 'md:justify-end' : 'md:justify-start',
            )}
          >
            {/* Per-row vertical spine segment (terminates at node center on final event) */}
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute left-4 top-0 w-[1.5px] -translate-x-1/2 bg-primary/45 md:left-1/2',
                isLast ? 'h-[28px]' : 'bottom-0',
              )}
            />

            {/* Horizontal connector stem linking meridian spine to card */}
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute top-[28px] z-0 h-px -translate-y-1/2 bg-border',
                'left-4 w-6',
                isRightDesktop ? 'md:left-1/2 md:w-[4%]' : 'md:left-auto md:right-1/2 md:w-[4%]',
              )}
            />

            {/* Meridian Node Dot */}
            <span
              aria-hidden="true"
              className={cn(
                'absolute left-4 top-[28px] z-10 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:left-1/2',
                node.isLandmark
                  ? 'h-3.5 w-3.5 border-2 border-primary bg-card ring-4 ring-primary/15'
                  : 'h-2.5 w-2.5 border-2 border-primary/70 bg-card',
                isExpanded && 'scale-125 bg-primary',
              )}
            />

            {/* Event Card */}
            <div className="w-full md:w-[46%]">
              <div
                className={cn(
                  'rounded-xl border bg-card/95 shadow-2xs transition-[border-color,box-shadow] duration-200 ease-out',
                  node.isLandmark
                    ? 'border-primary/30 bg-[color-mix(in_srgb,var(--primary)_3%,var(--card))]'
                    : 'border-border/85',
                  isExpanded && 'border-primary/50 shadow-sm',
                )}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleEvent(node.event.id)}
                  className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-3.5 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {node.dateLabel && (
                        <Badge
                          variant={node.isLandmark ? 'default' : 'secondary'}
                          className="px-1.5 py-0 text-[10px] tabular-nums"
                        >
                          {node.dateLabel}
                        </Badge>
                      )}
                      {matchScore !== undefined ? (
                        <Badge
                          variant="outline"
                          className="border-primary/35 bg-primary/8 px-1.5 py-0 text-[10px] font-medium tabular-nums text-primary"
                        >
                          {Math.round(matchScore * 100)}% match
                        </Badge>
                      ) : (
                        node.isLandmark && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                            Landmark
                          </span>
                        )
                      )}
                    </div>
                    <p className="font-serif text-sm font-semibold leading-snug text-foreground sm:text-base">
                      {node.event.name}
                    </p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <span
                        aria-hidden="true"
                        className="inline-flex items-end gap-0.5"
                        title={`${node.event.numberOfReferences} Scripture references`}
                      >
                        {Array.from({ length: 5 }, (_, barIdx) => (
                          <span
                            key={barIdx}
                            className={cn(
                              'w-1 rounded-full',
                              barIdx < magnitudeBars ? 'bg-primary/75' : 'bg-border/75',
                            )}
                            style={{ height: `${5 + barIdx * 2}px` }}
                          />
                        ))}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {node.event.numberOfReferences}{' '}
                        {node.event.numberOfReferences === 1 ? 'ref' : 'refs'}
                      </span>
                    </div>
                  </div>

                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground"
                  >
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                        isExpanded && 'rotate-180 text-primary',
                      )}
                    />
                  </span>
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
                        'px-3.5 pb-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:px-4 sm:pb-4',
                        isExpanded ? 'translate-y-0' : '-translate-y-1.5',
                      )}
                    >
                      {hasOpened && <InlineEventPreview eventId={node.event.id} />}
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

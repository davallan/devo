import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Link } from '@tanstack/react-router'
import type { DatasetEntityRef } from 'free-use-bible-api'
import { BookOpen, ExternalLink, GitBranch, MapPin, X } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { BibleEntityIcon } from '@/features/bible/components/BibleEntityIcon'
import { useTheographicEntity } from '@/features/bible/hooks/useBibleGraph'
import {
  BIBLICAL_ERAS,
  type BibleGraphEntityType,
  formatEventDuration,
  formatEventStartDate,
  formatVerseRefLabel,
  getBiblicalEraForDate,
} from '@/features/bible/lib/theographicApi'
import { useDisableMobileBackNav } from '@/hooks/useDisableMobileBackNav'
import { useIsMobile } from '@/hooks/useIsMobile'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface TimelineEventDetailsModalProps {
  eventId: string | null
  fallbackName?: string | null
  onSelectEvent?: (eventId: string) => void
  onClose: () => void
}

function EntityPillsSection({
  title,
  type,
  items,
  onSelectEvent,
  onNavigate,
}: {
  title: string
  type: BibleGraphEntityType
  items: readonly DatasetEntityRef[] | undefined
  onSelectEvent?: (eventId: string) => void
  onNavigate: () => void
}) {
  if (!items || items.length === 0) return null

  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          if (type === 'events' && onSelectEvent) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  hapticTap()
                  onSelectEvent(item.id)
                }}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BibleEntityIcon type={type} className="h-3.5 w-3.5" />
                <span>{item.name ?? item.id}</span>
              </button>
            )
          }
          return (
            <Link
              key={item.id}
              to="/bible/graph/$type/$id"
              params={{ type, id: item.id }}
              onClick={() => {
                hapticTap()
                onNavigate()
              }}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BibleEntityIcon type={type} className="h-3.5 w-3.5" />
              <span>{item.name ?? item.id}</span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

/**
 * Full timeline event details presented as a centered modal on desktop (`sm:`+)
 * and a right-edge slide-in side drawer (with swipe-right-to-dismiss) on mobile.
 */
export function TimelineEventDetailsModal({
  eventId,
  fallbackName,
  onSelectEvent,
  onClose,
}: TimelineEventDetailsModalProps) {
  const isMobile = useIsMobile()
  const open = Boolean(eventId)
  const { data: payload, isPending, isError, refetch } = useTheographicEntity(
    'events',
    eventId ?? '',
    open,
  )

  const dragRef = useRef<{ x: number; y: number; time: number; locked: boolean } | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const [dragX, setDragX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [isDismissing, setIsDismissing] = useState(false)

  useDisableMobileBackNav(open && isMobile)

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  const triggerAnimatedClose = () => {
    if (!isMobile) {
      onClose()
      return
    }
    if (isDismissing) return
    setIsDismissing(true)
    setDragX(window.innerWidth)
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setIsDismissing(false)
      setDragX(0)
      onClose()
    }, 200)
  }

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isMobile || !open || isDismissing || e.touches.length !== 1) return
    if (window.getSelection()?.toString().trim()) {
      dragRef.current = null
      return
    }
    const t = e.touches[0]
    dragRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: false }
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = dragRef.current
    if (!isMobile || !open || isDismissing || !start || e.touches.length !== 1) return
    const t = e.touches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (!start.locked) {
      if (dx > 12 && dx > Math.abs(dy) * 1.4) {
        start.locked = true
        setIsDragging(true)
      } else if (Math.abs(dy) > 12) {
        dragRef.current = null
        return
      } else {
        return
      }
    }
    setDragX(Math.max(0, dx))
  }

  const handleTouchEnd = () => {
    const start = dragRef.current
    dragRef.current = null
    setIsDragging(false)
    if (!start || !start.locked) {
      setDragX(0)
      return
    }
    const elapsed = Math.max(1, Date.now() - start.time)
    const velocity = dragX / elapsed
    if (dragX > 90 || (dragX > 36 && velocity > 0.45)) {
      triggerAnimatedClose()
      return
    }
    setDragX(0)
  }

  const ev = payload && payload.type === 'events' ? payload.data : null
  const title = ev?.name ?? fallbackName ?? 'Event Details'
  const dateLabel = ev ? formatEventStartDate(ev.startDate) : null
  const durationLabel = ev ? formatEventDuration(ev.duration) : null
  const era = ev ? BIBLICAL_ERAS.find((item) => item.id === getBiblicalEraForDate(ev.startDate)) : null
  const subtitleParts = [dateLabel, era?.label, durationLabel].filter(Boolean)

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          triggerAnimatedClose()
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            if (isMobile) e.preventDefault()
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          style={
            isMobile
              ? {
                  transform: `translateX(${dragX}px)`,
                  transition: isDragging
                    ? 'none'
                    : dragX > 0 || isDismissing
                      ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
                      : undefined,
                }
              : undefined
          }
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden bg-card text-card-foreground shadow-2xl focus:outline-none',
            isMobile
              ? cn(
                  'inset-y-0 right-0 h-dvh w-[min(92vw,24rem)] border-l border-border/80 pt-safe pb-[calc(1rem+env(safe-area-inset-bottom,0px))]',
                  open && !isDismissing && 'animate-slide-in-right',
                )
              : 'left-1/2 top-1/2 max-h-[min(82vh,44rem)] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border/85',
          )}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5 sm:py-4">
            <div className="min-w-0 space-y-1">
              <DialogPrimitive.Title className="font-serif text-lg font-semibold leading-snug text-foreground sm:text-xl">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-muted-foreground">
                {subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'Biblical event details'}
              </DialogPrimitive.Description>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticTap()
                triggerAnimatedClose()
              }}
              aria-label="Close event details"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5">
            {isPending ? (
              <LoadingSpinner label="Loading event details…" className="py-12" />
            ) : isError || !ev ? (
              <div className="space-y-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Connect once to load and cache full details for this event.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    hapticTap()
                    void refetch()
                  }}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <>
                <EntityPillsSection
                  title="Participants"
                  type="people"
                  items={ev.participants}
                  onNavigate={onClose}
                />
                <EntityPillsSection
                  title="Locations"
                  type="places"
                  items={ev.locations}
                  onNavigate={onClose}
                />
                <EntityPillsSection
                  title="People Groups"
                  type="groups"
                  items={ev.groups}
                  onNavigate={onClose}
                />
                {ev.partOf && (
                  <EntityPillsSection
                    title="Part Of"
                    type="events"
                    items={[ev.partOf]}
                    onSelectEvent={onSelectEvent}
                    onNavigate={onClose}
                  />
                )}
                {ev.predecessor && (
                  <EntityPillsSection
                    title="Preceded By"
                    type="events"
                    items={[ev.predecessor]}
                    onSelectEvent={onSelectEvent}
                    onNavigate={onClose}
                  />
                )}

                {ev.references.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Scripture Passages
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {ev.references.map((ref, idx) => (
                        <Link
                          key={`${ref.book}:${ref.chapter}:${ref.verse}:${idx}`}
                          to="/bible"
                          search={{
                            book: ref.book,
                            chapter: ref.chapter,
                            verse: ref.verse,
                            ...(ref.endVerse && ref.endVerse > ref.verse
                              ? { endVerse: ref.endVerse }
                              : {}),
                          }}
                          onClick={() => {
                            hapticTap()
                            onClose()
                          }}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-background/70 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{formatVerseRefLabel(ref)}</span>
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex items-center gap-2">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-9 flex-1 gap-1.5 text-xs sm:h-8"
                      onClick={() => {
                        hapticTap()
                        onClose()
                      }}
                    >
                      <Link to="/bible/graph" search={{ focus: ev.id }}>
                        <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>In Graph</span>
                      </Link>
                    </Button>
                    {ev.locations && ev.locations.length > 0 && (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-9 flex-1 gap-1.5 text-xs sm:h-8"
                        onClick={() => {
                          hapticTap()
                          onClose()
                        }}
                      >
                        <Link to="/bible/map" search={{ event: ev.id }}>
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>On Map</span>
                        </Link>
                      </Button>
                    )}
                  </div>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-8 w-full justify-center text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      hapticTap()
                      onClose()
                    }}
                  >
                    <Link to="/bible/graph/$type/$id" params={{ type: 'events', id: ev.id }}>
                      <span>Open standalone page</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

import { useCallback, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useNavigate } from '@tanstack/react-router'
import { BookMarked, BookOpen, Loader2, X } from 'lucide-react'
import { ScrollOverflowIndicator } from '@/components/shared/ScrollOverflowIndicator'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { useActiveDate } from '@/contexts/active-date-context'
import { usePreferences } from '@/contexts/preferences-context'
import type { ResolvedVerseOfTheDay } from '@/features/bible/lib/verseOfTheDay'
import { VERSE_IMAGE_FONT_SPECS } from '@/features/bible/lib/verseImageConfig'
import { useDisableMobileBackNav } from '@/hooks/useDisableMobileBackNav'
import { useHasMoreBelow } from '@/hooks/useHasMoreBelow'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface VerseOfTheDayOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  verse: ResolvedVerseOfTheDay | null
  loading: boolean
  error: string | null
}

function getVerseTypographyClass(textLength: number): string {
  if (textLength <= 90) {
    return 'text-balance text-2xl leading-[1.45] sm:text-4xl sm:leading-[1.4]'
  }
  if (textLength <= 180) {
    return 'text-balance text-xl leading-[1.5] sm:text-3xl sm:leading-[1.44]'
  }
  if (textLength <= 280) {
    return 'text-balance text-lg leading-[1.55] sm:text-2xl sm:leading-[1.48]'
  }
  if (textLength <= 420) {
    return 'text-pretty text-base leading-[1.6] sm:text-xl sm:leading-[1.52]'
  }
  return 'text-pretty text-base leading-[1.65] sm:text-lg sm:leading-[1.6]'
}

/**
 * Full-viewport Verse of the Day overlay modeled after the Command Palette & Verse Image Studio.
 * Leaves the background transparent while AppShell hides the page behind it so the live
 * animated gradient backdrop shines through, framed with editorial typography and no version attribution.
 */
export function VerseOfTheDayOverlay({
  open,
  onOpenChange,
  verse,
  loading,
  error,
}: VerseOfTheDayOverlayProps) {
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const todayKey = useTodayDateKey()
  const { setActiveDateKey } = useActiveDate()
  const { readingSettings } = usePreferences()
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null)
  const scrollElRef = useRef<HTMLDivElement | null>(null)
  const handleScrollRef = useCallback((node: HTMLDivElement | null) => {
    scrollElRef.current = node
    setScrollEl(node)
  }, [])

  useDisableMobileBackNav(open && isMobile)

  const isVeryLongVerse = (verse?.text.length ?? 0) > 420
  const hasMoreBelow = useHasMoreBelow(
    open ? scrollEl : null,
    `${verse?.dateKey ?? ''}:${verse?.text.length ?? 0}:${loading ? 1 : 0}`,
  )
  const fontStack = VERSE_IMAGE_FONT_SPECS[readingSettings.fontFamily].stack
  const displayDate = verse ? formatDisplayDate(parseDateKey(verse.dateKey)) : null

  const handleClose = () => {
    hapticTap()
    onOpenChange(false)
  }

  const handleReadInBible = () => {
    if (!verse) return
    hapticTap()
    onOpenChange(false)
    void navigate({
      to: '/bible',
      search: {
        book: verse.bookId,
        chapter: verse.chapter,
        verse: verse.verse,
        ...(verse.endVerse ? { endVerse: verse.endVerse } : {}),
      },
    })
    window.scrollTo({ top: 0 })
  }

  const handleGoToTodaysReading = () => {
    hapticTap()
    setActiveDateKey(todayKey)
    onOpenChange(false)
    void navigate({ to: '/read' })
    window.scrollTo({ top: 0 })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="command-overlay bg-transparent backdrop-blur-none" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            scrollElRef.current?.focus({ preventScroll: true })
          }}
          className="command-dialog-surface command-dialog-fullscreen fixed inset-0 z-50 flex h-dvh w-full flex-col overflow-hidden bg-transparent text-foreground focus:outline-none"
        >
          <DialogTitle className="sr-only">
            {verse ? `Verse of the Day: ${verse.reference}` : 'Verse of the Day'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {verse ? verse.text : 'Daily curated Scripture verse.'}
          </DialogDescription>

          {/* Subtle radial legibility wash matching the Verse Image Builder while letting the animated backdrop show through */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, color-mix(in oklch, var(--background) 22%, transparent) 0%, color-mix(in oklch, var(--background) 10%, transparent) 55%, color-mix(in oklch, var(--background) 32%, transparent) 100%)',
            }}
          />

          {/* Pinned desktop close button so it stays reachable while scrolling long verses */}
          <DialogPrimitive.Close asChild>
            <button
              type="button"
              onClick={() => hapticTap()}
              aria-label="Close Verse of the Day"
              className="absolute right-6 top-[calc(1.25rem+env(safe-area-inset-top,0px))] z-20 hidden h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-border/70 bg-card/65 text-muted-foreground backdrop-blur-md transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </DialogPrimitive.Close>

          {/* Scrollable editorial stage with safe vertical centering (my-auto avoids top-clipping on overflow) */}
          <div
            ref={handleScrollRef}
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain pt-safe pb-safe focus:outline-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                handleClose()
              }
            }}
          >
            <div
              className="flex flex-1 flex-col items-center px-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] pt-8 sm:px-8 sm:pb-12 sm:pt-16"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  handleClose()
                }
              }}
            >
              <div className="my-auto w-full max-w-2xl">
                {/* Editorial inset frame matching the Verse Image Builder */}
                <div
                  className={cn(
                    'relative border border-primary/25 dark:border-primary/30',
                    isVeryLongVerse
                      ? 'px-5 py-7 sm:px-10 sm:py-10'
                      : 'px-6 py-10 sm:px-12 sm:py-14',
                  )}
                >
                  <div
                    className={cn(
                      'flex flex-col items-center gap-1 text-center',
                      isVeryLongVerse ? 'mb-4 sm:mb-6' : 'mb-6 sm:mb-8',
                    )}
                  >
                    <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-primary/85">
                      {verse?.holidayName
                        ? `Verse of the Day · ${verse.holidayName}`
                        : 'Verse of the Day'}
                    </p>
                    {displayDate && (
                      <p className="text-xs text-muted-foreground">{displayDate}</p>
                    )}
                  </div>

                  {loading ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground">Loading today’s verse…</p>
                    </div>
                  ) : error || !verse ? (
                    <div className="space-y-2 py-10 text-center">
                      <p className="font-serif text-lg font-medium text-foreground">
                        Couldn’t load today’s verse
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {error ?? 'Check your Offline Bible and Verse of the Day add-on in Settings.'}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center text-center">
                      {/* Opening ornamental quote mark */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'select-none font-serif font-semibold leading-none text-primary/45 dark:text-primary/55',
                          isVeryLongVerse
                            ? '-mb-2 text-5xl sm:-mb-1.5 sm:text-6xl'
                            : '-mb-3 text-6xl sm:-mb-2 sm:text-7xl',
                        )}
                        style={{ fontFamily: 'Georgia, serif' }}
                      >
                        “
                      </span>

                      {/* Verse body */}
                      <blockquote
                        className={cn(
                          'max-w-xl break-words font-normal text-foreground',
                          getVerseTypographyClass(verse.text.length),
                        )}
                        style={{ fontFamily: fontStack }}
                      >
                        {verse.text}
                      </blockquote>

                      {/* Accent divider rule */}
                      <div
                        aria-hidden="true"
                        className={cn(
                          'h-[2.5px] w-12 rounded-full bg-primary/60 dark:bg-primary/70',
                          isVeryLongVerse ? 'my-5 sm:my-6' : 'my-6 sm:my-7',
                        )}
                      />

                      {/* Reference (intentionally no version attribution) */}
                      <p
                        className="text-base font-semibold tracking-wide text-primary sm:text-lg"
                        style={{ fontFamily: fontStack }}
                      >
                        {verse.reference}
                      </p>
                    </div>
                  )}
                </div>

                {/* Quiet action row */}
                {verse && !loading && (
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:mt-7">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 bg-card/65 px-3.5 backdrop-blur-md sm:h-9"
                      onClick={handleReadInBible}
                    >
                      <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Read Chapter</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 bg-card/65 px-3.5 backdrop-blur-md sm:h-9"
                      onClick={handleGoToTodaysReading}
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Today’s Reading</span>
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="hidden h-9 px-4 sm:inline-flex"
                      onClick={handleClose}
                    >
                      <span>Continue</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <ScrollOverflowIndicator
            visible={hasMoreBelow}
            fadeClassName="from-background/80 via-background/40"
            className="z-10 pb-[calc(0.25rem+env(safe-area-inset-bottom,0px))]"
          />

          {/* Thumb-reachable mobile close button matching Command Palette */}
          <DialogPrimitive.Close asChild>
            <button
              type="button"
              onClick={() => hapticTap()}
              aria-label="Close Verse of the Day"
              className="command-mobile-close absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] right-4 z-20 flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-border/80 bg-popover/95 text-foreground shadow-lg backdrop-blur-md transition-all hover:bg-accent active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden dark:border-foreground/15"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}

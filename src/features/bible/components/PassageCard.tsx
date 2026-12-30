import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { Headphones, Pause, RefreshCw } from 'lucide-react'
import { PassageSkeleton } from '@/components/shared/ContentSkeleton'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import type { ReadingSettings } from '@/contexts/preferences-context'
import { BsbPassageContent } from '@/features/bible/components/BsbPassageContent'
import { PassageAudioPlayer } from '@/features/bible/components/PassageAudioPlayer'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageCardProps {
  passageKey: string
  loadingLabel: string
  passageData: BsbPassageResult | null
  loading: boolean
  errorCode: string | null
  readingSettings: ReadingSettings
  selectable?: boolean
  highlightedVerses?: ReadonlySet<string>
  bookmarkedVerses?: ReadonlySet<string>
  onFootnoteClick?: (noteId: number) => void
  passageContainerRef: React.RefObject<HTMLDivElement | null>
  onMouseMove?: (e: React.MouseEvent<HTMLDivElement>) => void
  onMouseLeave?: () => void
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void
  onRetry: () => void
  headerActions?: React.ReactNode
  stickyHeaderActions?: React.ReactNode
  hideHeaderTitle?: boolean
  hideHeader?: boolean
  audioPlayerPlacement?: 'inside' | 'above'
  footer?: React.ReactNode
}

export function PassageCard({
  passageKey,
  loadingLabel,
  passageData,
  loading,
  errorCode,
  readingSettings,
  selectable = true,
  highlightedVerses,
  bookmarkedVerses,
  onFootnoteClick,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onRetry,
  headerActions,
  stickyHeaderActions,
  hideHeaderTitle = false,
  hideHeader = false,
  audioPlayerPlacement,
  footer,
}: PassageCardProps) {
  const {
    isOpen,
    passageKey: audioPassageKey,
    tracks,
    activeTrackIndex,
    activeTrack,
    isPlaying,
    isLoading,
    error: audioError,
    pendingAutoplayKey,
    consumePendingAutoplay,
    startPassage,
    togglePlayPause,
    seek,
    skipBy,
    prevTrack,
    nextTrack,
    retry,
    close,
    enterAmbient,
  } = usePassageAudio()

  useEffect(() => {
    if (passageData && pendingAutoplayKey === passageKey) {
      consumePendingAutoplay(passageData, passageKey)
    }
  }, [passageData, passageKey, pendingAutoplayKey, consumePendingAutoplay])

  const hasAudio = Boolean(
    passageData?.chapters.some((ch) => Object.keys(ch.audioLinks).length > 0),
  )
  const isCurrentAudioOpen = isOpen && audioPassageKey === passageKey
  const isCurrentAudioPlaying = isCurrentAudioOpen && isPlaying

  const headerRef = useRef<HTMLDivElement | null>(null)
  const stickyBarRef = useRef<HTMLDivElement | null>(null)
  const [isStickyFloating, setIsStickyFloating] = useState(false)
  const hasPassageData = Boolean(passageData)

  useEffect(() => {
    const header = headerRef.current
    if (!hasPassageData || !header || typeof IntersectionObserver === 'undefined') {
      setIsStickyFloating(false)
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return
        const topEdge = entry.rootBounds ? entry.rootBounds.top : 0
        const scrolledPastHeader =
          !entry.isIntersecting && entry.boundingClientRect.bottom <= topEdge + 1
        setIsStickyFloating((prev) => (prev === scrolledPastHeader ? prev : scrolledPastHeader))
      },
      {
        rootMargin: '-8px 0px 0px 0px',
        threshold: 0,
      },
    )
    observer.observe(header)
    return () => {
      observer.disconnect()
    }
  }, [hasPassageData, passageKey])

  useEffect(() => {
    if (
      !isStickyFloating &&
      stickyBarRef.current &&
      document.activeElement instanceof HTMLElement &&
      stickyBarRef.current.contains(document.activeElement)
    ) {
      document.activeElement.blur()
    }
  }, [isStickyFloating])

  const renderActionButtons = (customActions: React.ReactNode, compact = false) =>
    hasAudio || customActions ? (
      <div className={cn('flex shrink-0 items-center', compact ? 'gap-1 sm:gap-1.5' : 'gap-1.5')}>
        {customActions}
        {hasAudio && (
          <Button
            type="button"
            variant={isCurrentAudioOpen ? 'secondary' : 'ghost'}
            size="sm"
            className="h-9 w-9 shrink-0 gap-1.5 px-0 text-xs sm:h-8 sm:w-auto sm:px-2.5"
            onClick={() => {
              hapticTap()
              if (!isCurrentAudioOpen) {
                startPassage(passageData!, passageKey)
              } else {
                togglePlayPause()
              }
            }}
            aria-label={isCurrentAudioPlaying ? 'Pause passage audio' : 'Listen to passage audio'}
          >
            {isCurrentAudioPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Headphones className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isCurrentAudioPlaying ? 'Pause' : 'Listen'}</span>
          </Button>
        )}
      </div>
    ) : null

  const actionButtons = hideHeader ? null : renderActionButtons(headerActions)
  const stickyActions = renderActionButtons(
    stickyHeaderActions !== undefined ? stickyHeaderActions : headerActions,
    true,
  )
  const resolvedAudioPlacement = audioPlayerPlacement ?? (hideHeader ? 'above' : 'inside')
  const audioPlayer = isCurrentAudioOpen ? (
    <PassageAudioPlayer
      tracks={tracks}
      activeTrackIndex={activeTrackIndex}
      activeTrack={activeTrack}
      isPlaying={isPlaying}
      isLoading={isLoading}
      error={audioError}
      className={
        resolvedAudioPlacement === 'above'
          ? 'mb-4 border-border/80 bg-card shadow-xs'
          : undefined
      }
      onTogglePlayPause={togglePlayPause}
      onSeek={seek}
      onSkipBy={skipBy}
      onPrevTrack={prevTrack}
      onNextTrack={nextTrack}
      onRetry={retry}
      onClose={close}
      onEnterAmbient={enterAmbient}
    />
  ) : null

  return (
    <>
      {resolvedAudioPlacement === 'above' && audioPlayer}
      <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
        <CardContent className="px-4 py-5 sm:p-7">
          {loading ? (
            <PassageSkeleton label={`Loading ${loadingLabel}…`} className="py-4" />
          ) : errorCode ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-destructive">Could not load passage ({errorCode}).</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          ) : passageData ? (
            <div className="passage-sticky-scope relative [overflow-anchor:none]">
              <div
                aria-hidden="true"
                className={cn(
                  'passage-sticky-sentinel pointer-events-none absolute inset-x-0',
                  hideHeader ? 'top-0 h-20' : 'top-12 h-28',
                )}
              />
              <div
                aria-hidden="true"
                className={cn(
                  'passage-sticky-veil pointer-events-none fixed inset-x-0 top-0 z-30 h-[calc(max(0.625rem,env(safe-area-inset-top,0px))+4.5rem)] bg-linear-to-b from-background from-30% via-background/80 via-70% to-transparent transition-[opacity,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity] motion-reduce:transition-none sm:hidden',
                  isStickyFloating ? 'visible opacity-100' : 'invisible opacity-0',
                )}
              />
              <div className="sticky top-[max(0.625rem,env(safe-area-inset-top,0px))] z-40 h-0 overflow-visible">
                <div
                  ref={stickyBarRef}
                  aria-hidden={!isStickyFloating}
                  inert={!isStickyFloating}
                  className={cn(
                    'passage-sticky-bar flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/95 px-3 py-1.5 shadow-xs backdrop-blur-md transition-[opacity,transform,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,opacity] motion-reduce:transition-none dark:border-foreground/15 sm:gap-3 sm:px-4 sm:py-2',
                    isStickyFloating
                      ? 'visible translate-y-0 scale-100 opacity-100'
                      : 'invisible pointer-events-none -translate-y-full opacity-0',
                  )}
                >
                  <span className="min-w-0 truncate font-serif text-base font-semibold leading-tight">
                    {passageData.canonical}
                  </span>
                  {stickyActions}
                </div>
              </div>

              {hideHeader ? (
                <div ref={headerRef} aria-hidden="true" className="pointer-events-none h-px" />
              ) : (
                <div
                  ref={headerRef}
                  className="mb-4 flex items-center justify-between gap-3 border-b pb-3"
                >
                  <div className="min-w-0">
                    {!hideHeaderTitle && (
                      <h2 className="font-serif text-xl font-semibold">{passageData.canonical}</h2>
                    )}
                    <p className="text-xs text-muted-foreground">Berean Standard Bible</p>
                  </div>
                  {actionButtons}
                </div>
              )}

              {resolvedAudioPlacement === 'inside' && audioPlayer}

              <div
                ref={passageContainerRef}
                onMouseMove={selectable ? onMouseMove : undefined}
                onMouseLeave={selectable ? onMouseLeave : undefined}
                onClick={selectable ? onClick : undefined}
                className={cn(
                  'bible-passage',
                  selectable && 'bible-passage-selectable',
                  `bible-font-${readingSettings.fontFamily}`,
                  `bible-size-${readingSettings.fontSize}`,
                  `bible-spacing-${readingSettings.lineSpacing}`,
                  !readingSettings.showVerseNumbers && 'bible-hide-verses',
                  !readingSettings.showFootnotes && 'bible-hide-footnotes',
                  readingSettings.redLetters && 'bible-red-letter',
                )}
              >
                <BsbPassageContent
                  passage={passageData}
                  highlightedVerses={highlightedVerses}
                  bookmarkedVerses={bookmarkedVerses}
                  onFootnoteClick={onFootnoteClick}
                />
              </div>
            </div>
          ) : null}
        </CardContent>
        {!loading && !errorCode && passageData && footer}
      </Card>
    </>
  )
}

import type React from 'react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Headphones, Pause, RefreshCw } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePassageAudio, usePassageAudioProgress } from '@/contexts/passage-audio-context'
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
  passageContainerRef: React.RefObject<HTMLDivElement | null>
  onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void
  onMouseLeave: () => void
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
  onRetry: () => void
  footer?: React.ReactNode
}

function ActiveVerseIndicator({
  containerRef,
  enabled,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>
  enabled: boolean
}) {
  const { activeVerse } = usePassageAudioProgress()
  const [barRect, setBarRect] = useState<{ top: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!enabled || !activeVerse || !container) {
      const id = window.requestAnimationFrame(() => setBarRect(null))
      return () => window.cancelAnimationFrame(id)
    }

    const measure = () => {
      const selector = `[data-book-id="${CSS.escape(activeVerse.bookId)}"][data-chapter="${activeVerse.chapterNumber}"][data-verse="${activeVerse.verse}"]`
      const elements = container.querySelectorAll<HTMLElement>(selector)
      if (elements.length === 0) {
        setBarRect(null)
        return
      }
      const containerRect = container.getBoundingClientRect()
      let minTop = Number.POSITIVE_INFINITY
      let maxBottom = Number.NEGATIVE_INFINITY
      for (const el of elements) {
        const rect = el.getBoundingClientRect()
        if (rect.height === 0) continue
        minTop = Math.min(minTop, rect.top)
        maxBottom = Math.max(maxBottom, rect.bottom)
      }
      if (!Number.isFinite(minTop) || !Number.isFinite(maxBottom)) {
        setBarRect(null)
        return
      }
      setBarRect({
        top: Math.max(0, minTop - containerRect.top),
        height: Math.max(12, maxBottom - minTop),
      })
    }

    const rafId = window.requestAnimationFrame(measure)
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(container)

    return () => {
      window.cancelAnimationFrame(rafId)
      observer?.disconnect()
    }
  }, [activeVerse, containerRef, enabled])

  if (!enabled || !activeVerse || !barRect) return null

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -left-2.5 w-0.5 rounded-full bg-primary transition-[top,height,opacity] duration-200 sm:-left-3.5"
      style={{ top: barRect.top, height: barRect.height }}
    />
  )
}

export function PassageCard({
  passageKey,
  loadingLabel,
  passageData,
  loading,
  errorCode,
  readingSettings,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onRetry,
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

  return (
    <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
      <CardContent className="px-4 py-5 sm:p-7">
        {loading ? (
          <LoadingSpinner
            label={`Loading ${loadingLabel}…`}
            className="py-16"
          />
        ) : errorCode ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-destructive">Could not load passage ({errorCode}).</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : passageData ? (
          <div>
            <div className="mb-4 flex items-center justify-between gap-2 border-b pb-3">
              <div className="min-w-0">
                <h2 className="font-serif text-xl font-semibold">{passageData.canonical}</h2>
                <p className="text-xs text-muted-foreground">Berean Standard Bible</p>
              </div>
              {hasAudio && (
                <Button
                  type="button"
                  variant={isCurrentAudioOpen ? 'secondary' : 'outline'}
                  size="sm"
                  className="h-7 shrink-0 gap-1.5 px-2.5 text-xs"
                  onClick={() => {
                    hapticTap()
                    if (!isCurrentAudioOpen) {
                      startPassage(passageData, passageKey)
                    } else {
                      togglePlayPause()
                    }
                  }}
                  aria-label={
                    isCurrentAudioPlaying ? 'Pause passage audio' : 'Listen to passage audio'
                  }
                >
                  {isCurrentAudioPlaying ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Headphones className="h-3.5 w-3.5" />
                  )}
                  <span>{isCurrentAudioPlaying ? 'Pause' : 'Listen'}</span>
                </Button>
              )}
            </div>

            {isCurrentAudioOpen && (
              <PassageAudioPlayer
                tracks={tracks}
                activeTrackIndex={activeTrackIndex}
                activeTrack={activeTrack}
                isPlaying={isPlaying}
                isLoading={isLoading}
                error={audioError}
                onTogglePlayPause={togglePlayPause}
                onSeek={seek}
                onSkipBy={skipBy}
                onPrevTrack={prevTrack}
                onNextTrack={nextTrack}
                onRetry={retry}
                onClose={close}
              />
            )}

            <div
              ref={passageContainerRef}
              onMouseMove={onMouseMove}
              onMouseLeave={onMouseLeave}
              onClick={onClick}
              className={cn(
                'relative bible-passage bible-passage-selectable',
                `bible-font-${readingSettings.fontFamily}`,
                `bible-size-${readingSettings.fontSize}`,
                `bible-spacing-${readingSettings.lineSpacing}`,
                !readingSettings.showVerseNumbers && 'bible-hide-verses',
                readingSettings.redLetters && 'bible-red-letter',
              )}
            >
              <ActiveVerseIndicator
                containerRef={passageContainerRef}
                enabled={isCurrentAudioOpen}
              />
              <BsbPassageContent passage={passageData} />
            </div>

            {footer}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

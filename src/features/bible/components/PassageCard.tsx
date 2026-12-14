import type React from 'react'
import { useEffect } from 'react'
import { Headphones, Pause, RefreshCw } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePassageAudio } from '@/contexts/passage-audio-context'
import type { ReadingSettings } from '@/contexts/preferences-context'
import { BsbPassageContent } from '@/features/bible/components/BsbPassageContent'
import { PassageAudioPlayer } from '@/features/bible/components/PassageAudioPlayer'
import { PassageFooterAction } from '@/features/bible/components/PassageFooterAction'
import type { DailyPassage } from '@/features/bible/data/readingPlan'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageCardProps {
  passageKey: string
  currentPassage: DailyPassage | undefined
  passageData: BsbPassageResult | null
  loading: boolean
  errorCode: string | null
  isCurrentDone: boolean
  nextPassage: DailyPassage | null
  readingSettings: ReadingSettings
  passageContainerRef: React.RefObject<HTMLDivElement | null>
  onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void
  onMouseLeave: () => void
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
  onRetry: () => void
  onNextPassage: () => void
  onCompleteToday: () => void
}

export function PassageCard({
  passageKey,
  currentPassage,
  passageData,
  loading,
  errorCode,
  isCurrentDone,
  nextPassage,
  readingSettings,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onRetry,
  onNextPassage,
  onCompleteToday,
}: PassageCardProps) {
  const audio = usePassageAudio()

  useEffect(() => {
    if (passageData && audio.pendingAutoplayKey === passageKey) {
      audio.consumePendingAutoplay(passageData, passageKey)
    }
  }, [passageData, passageKey, audio])

  const hasAudio = Boolean(
    passageData?.chapters.some((ch) => Object.keys(ch.audioLinks).length > 0),
  )
  const isCurrentAudioOpen = audio.isOpen && audio.passageKey === passageKey
  const isCurrentAudioPlaying = isCurrentAudioOpen && audio.isPlaying

  return (
    <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
      <CardContent className="px-4 py-5 sm:p-7">
        {loading ? (
          <LoadingSpinner
            label={`Loading ${currentPassage?.reference ?? 'passage'}…`}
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
                      audio.startPassage(passageData, passageKey)
                    } else {
                      audio.togglePlayPause()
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
                tracks={audio.tracks}
                activeTrackIndex={audio.activeTrackIndex}
                activeTrack={audio.activeTrack}
                isPlaying={audio.isPlaying}
                isLoading={audio.isLoading}
                currentTime={audio.currentTime}
                duration={audio.duration}
                error={audio.error}
                onTogglePlayPause={audio.togglePlayPause}
                onSeek={audio.seek}
                onSkipBy={audio.skipBy}
                onPrevTrack={audio.prevTrack}
                onNextTrack={audio.nextTrack}
                onRetry={audio.retry}
                onClose={audio.close}
              />
            )}

            <div
              ref={passageContainerRef}
              onMouseMove={onMouseMove}
              onMouseLeave={onMouseLeave}
              onClick={onClick}
              className={cn(
                'bible-passage',
                `bible-font-${readingSettings.fontFamily}`,
                `bible-size-${readingSettings.fontSize}`,
                `bible-spacing-${readingSettings.lineSpacing}`,
                !readingSettings.showVerseNumbers && 'bible-hide-verses',
                readingSettings.redLetters && 'bible-red-letter',
              )}
            >
              <BsbPassageContent passage={passageData} />
            </div>

            <PassageFooterAction
              nextPassage={nextPassage}
              isCurrentDone={isCurrentDone}
              onNextPassage={onNextPassage}
              onCompleteToday={onCompleteToday}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

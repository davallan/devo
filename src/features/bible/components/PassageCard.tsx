import type React from 'react'
import { CheckCircle2, Headphones, Pause, RefreshCw } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { ReadingSettings } from '@/contexts/preferences-context'
import { BsbPassageContent } from '@/features/bible/components/BsbPassageContent'
import { PassageAudioPlayer } from '@/features/bible/components/PassageAudioPlayer'
import { PassageFooterAction } from '@/features/bible/components/PassageFooterAction'
import type { DailyPassage } from '@/features/bible/data/readingPlan'
import { usePassageAudio } from '@/features/bible/hooks/usePassageAudio'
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
  onUpdateReadingSettings: (patch: Partial<ReadingSettings>) => Promise<void>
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
  onUpdateReadingSettings,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onRetry,
  onNextPassage,
  onCompleteToday,
}: PassageCardProps) {
  const audio = usePassageAudio({
    passage: passageData,
    passageKey,
    preferredReader: readingSettings.audioReader,
    playbackRate: readingSettings.audioPlaybackRate,
    onChangeReader: (reader) => {
      void onUpdateReadingSettings({ audioReader: reader })
    },
    onChangePlaybackRate: (rate) => {
      void onUpdateReadingSettings({ audioPlaybackRate: rate })
    },
  })

  return (
    <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
      <CardContent className="px-4 py-5 sm:p-7">
        <audio {...audio.audioElementProps} />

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
              <div className="flex shrink-0 items-center gap-2">
                {audio.hasAudio && (
                  <Button
                    type="button"
                    variant={audio.isOpen ? 'secondary' : 'outline'}
                    size="sm"
                    className="h-7 gap-1.5 px-2.5 text-xs"
                    onClick={() => {
                      hapticTap()
                      if (!audio.isOpen) {
                        audio.openAndPlay()
                      } else {
                        audio.togglePlayPause()
                      }
                    }}
                    aria-label={audio.isOpen && audio.isPlaying ? 'Pause passage audio' : 'Listen to passage audio'}
                  >
                    {audio.isOpen && audio.isPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Headphones className="h-3.5 w-3.5" />
                    )}
                    <span>{audio.isOpen && audio.isPlaying ? 'Pause' : 'Listen'}</span>
                  </Button>
                )}
                {isCurrentDone && (
                  <Badge variant="secondary" className="gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    Read
                  </Badge>
                )}
              </div>
            </div>

            {audio.isOpen && (
              <PassageAudioPlayer
                tracks={audio.tracks}
                activeTrackIndex={audio.activeTrackIndex}
                activeTrack={audio.activeTrack}
                activeReader={audio.activeReader}
                availableReaders={audio.availableReaders}
                isPlaying={audio.isPlaying}
                isLoading={audio.isLoading}
                currentTime={audio.currentTime}
                duration={audio.duration}
                playbackRate={audio.playbackRate}
                error={audio.error}
                onTogglePlayPause={audio.togglePlayPause}
                onSeek={audio.seek}
                onSkipBy={audio.skipBy}
                onPrevTrack={audio.prevTrack}
                onNextTrack={audio.nextTrack}
                onCyclePlaybackRate={audio.cyclePlaybackRate}
                onSelectReader={audio.selectReader}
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
              <BsbPassageContent passage={passageData} activeAudioVerse={audio.activeVerse} />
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

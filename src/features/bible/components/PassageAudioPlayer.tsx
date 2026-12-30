import {
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { type AudioTrack, usePassageAudioProgress } from '@/contexts/passage-audio-context'
import { AudioScrubberBar } from '@/features/bible/components/AudioScrubberBar'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageAudioPlayerProps {
  tracks: AudioTrack[]
  activeTrackIndex: number
  activeTrack: AudioTrack | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
  className?: string
  onTogglePlayPause: () => void
  onSeek: (seconds: number) => void
  onSkipBy: (deltaSeconds: number) => void
  onPrevTrack: () => void
  onNextTrack: () => void
  onRetry: () => void
  onClose: () => void
  onEnterAmbient: () => void
}

export function PassageAudioPlayer({
  tracks,
  activeTrackIndex,
  activeTrack,
  isPlaying,
  isLoading,
  error,
  className,
  onTogglePlayPause,
  onSeek,
  onSkipBy,
  onPrevTrack,
  onNextTrack,
  onRetry,
  onClose,
  onEnterAmbient,
}: PassageAudioPlayerProps) {
  const { currentTime, duration } = usePassageAudioProgress()
  if (!activeTrack) return null

  const trackKey = `${activeTrack.bookId}:${activeTrack.chapterNumber}`
  const hasMultipleTracks = tracks.length > 1
  const canPrev = activeTrackIndex > 0
  const canNext = activeTrackIndex < tracks.length - 1

  return (
    <div
      role="region"
      aria-label="Passage audio player"
      className={cn('mb-5 rounded-xl border bg-muted/40 px-3 py-2.5', className)}
    >
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="default"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-full sm:h-8 sm:w-8"
          onClick={() => {
            hapticTap()
            onTogglePlayPause()
          }}
          aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause audio' : 'Play audio'}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px]" />
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground sm:h-7 sm:w-7"
          onClick={() => {
            hapticTap()
            onSkipBy(-15)
          }}
          aria-label="Rewind 15 seconds"
          title="Rewind 15s"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>

        <AudioScrubberBar
          trackKey={trackKey}
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          ariaLabel="Audio progress"
          onSeek={onSeek}
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground sm:h-7 sm:w-7"
          onClick={() => {
            hapticTap()
            onEnterAmbient()
          }}
          aria-label="Enter ambient mode"
          title="Ambient mode"
        >
          <AudioWaveform className="h-3.5 w-3.5" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground sm:h-7 sm:w-7"
          onClick={() => {
            hapticTap()
            onClose()
          }}
          aria-label="Close audio player"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {hasMultipleTracks && (
        <div className="mt-1.5 flex items-center justify-center gap-1 border-t border-border/60 pt-1.5 text-xs">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 sm:h-7 sm:w-7"
            disabled={!canPrev}
            onClick={() => {
              hapticTap()
              onPrevTrack()
            }}
            aria-label="Previous chapter"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="truncate font-medium text-foreground">
            {activeTrack.label}{' '}
            <span className="text-muted-foreground">
              ({activeTrackIndex + 1}/{tracks.length})
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 sm:h-7 sm:w-7"
            disabled={!canNext}
            onClick={() => {
              hapticTap()
              onNextTrack()
            }}
            aria-label="Next chapter"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-destructive/10 px-2.5 py-1 text-xs text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              hapticTap()
              onRetry()
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
    </div>
  )
}

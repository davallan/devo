import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { type AudioTrack, formatAudioTime } from '@/features/bible/hooks/usePassageAudio'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { hapticTap } from '@/lib/haptics'

interface PassageAudioPlayerProps {
  tracks: AudioTrack[]
  activeTrackIndex: number
  activeTrack: AudioTrack | null
  activeReader: string | null
  availableReaders: string[]
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  playbackRate: number
  error: string | null
  onTogglePlayPause: () => void
  onSeek: (seconds: number) => void
  onSkipBy: (deltaSeconds: number) => void
  onPrevTrack: () => void
  onNextTrack: () => void
  onCyclePlaybackRate: () => void
  onSelectReader: (reader: string) => void
  onRetry: () => void
  onClose: () => void
}

export function PassageAudioPlayer({
  tracks,
  activeTrackIndex,
  activeTrack,
  activeReader,
  availableReaders,
  isPlaying,
  isLoading,
  currentTime,
  duration,
  playbackRate,
  error,
  onTogglePlayPause,
  onSeek,
  onSkipBy,
  onPrevTrack,
  onNextTrack,
  onCyclePlaybackRate,
  onSelectReader,
  onRetry,
  onClose,
}: PassageAudioPlayerProps) {
  if (!activeTrack) return null

  const hasMultipleTracks = tracks.length > 1
  const canPrev = activeTrackIndex > 0
  const canNext = activeTrackIndex < tracks.length - 1
  const maxDuration = duration > 0 ? duration : 0

  return (
    <div
      role="region"
      aria-label="Passage audio player"
      className="sticky top-[calc(env(safe-area-inset-top,0px)+0.5rem)] z-40 mb-5 rounded-xl border bg-card/95 px-3 py-2.5 shadow-md backdrop-blur-md"
    >
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="default"
          size="icon"
          className="h-8 w-8 shrink-0 rounded-full"
          onClick={() => {
            hapticTap()
            onTogglePlayPause()
          }}
          aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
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
          className="h-7 w-7 shrink-0 text-muted-foreground"
          onClick={() => {
            hapticTap()
            onSkipBy(-15)
          }}
          aria-label="Rewind 15 seconds"
          title="Rewind 15s"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>

        <input
          type="range"
          min={0}
          max={maxDuration || 100}
          step={0.5}
          value={maxDuration > 0 ? Math.min(currentTime, maxDuration) : 0}
          disabled={maxDuration <= 0}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Audio progress"
          className="h-1.5 min-w-0 flex-1 cursor-pointer accent-primary disabled:opacity-50"
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground"
          onClick={() => {
            hapticTap()
            onSkipBy(15)
          }}
          aria-label="Forward 15 seconds"
          title="Forward 15s"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </Button>

        <span className="shrink-0 pl-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
          {formatAudioTime(currentTime)}
          {maxDuration > 0 ? ` / ${formatAudioTime(maxDuration)}` : ''}
        </span>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground"
          onClick={() => {
            hapticTap()
            onClose()
          }}
          aria-label="Close audio player"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1">
          {hasMultipleTracks ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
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
                className="h-6 w-6 shrink-0"
                disabled={!canNext}
                onClick={() => {
                  hapticTap()
                  onNextTrack()
                }}
                aria-label="Next chapter"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <span className="flex items-center gap-1.5 truncate font-medium text-foreground">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-primary" />
              {activeTrack.label}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {availableReaders.length > 1 && activeReader ? (
            <label className="inline-flex items-center">
              <span className="sr-only">Narrator</span>
              <select
                value={activeReader}
                onChange={(e) => {
                  hapticTap()
                  onSelectReader(e.target.value)
                }}
                aria-label="Select narrator"
                className="h-6 max-w-[9.5rem] cursor-pointer truncate rounded-md border bg-background px-1.5 text-[11px] text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {availableReaders.map((reader) => (
                  <option key={reader} value={reader}>
                    {getAudioReaderLabel(reader)}
                  </option>
                ))}
              </select>
            </label>
          ) : activeReader ? (
            <span className="text-[11px] text-muted-foreground">
              {getAudioReaderLabel(activeReader)}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => {
              hapticTap()
              onCyclePlaybackRate()
            }}
            aria-label={`Playback speed ${playbackRate}x`}
            className="h-6 cursor-pointer rounded-md border bg-background px-2 text-[11px] font-medium tabular-nums text-foreground transition-colors hover:bg-accent"
          >
            {playbackRate}×
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-destructive/10 px-2.5 py-1 text-xs text-destructive">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              hapticTap()
              onRetry()
            }}
            className="inline-flex cursor-pointer items-center gap-1 font-medium underline underline-offset-2"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
    </div>
  )
}

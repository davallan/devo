import { useEffect, useRef, useState } from 'react'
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
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface PassageAudioPlayerProps {
  tracks: AudioTrack[]
  activeTrackIndex: number
  activeTrack: AudioTrack | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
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
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const isPointerScrubbingRef = useRef(false)
  const trackKey = activeTrack ? `${activeTrack.bookId}:${activeTrack.chapterNumber}` : ''
  const [prevTrackKey, setPrevTrackKey] = useState(trackKey)
  if (prevTrackKey !== trackKey) {
    setPrevTrackKey(trackKey)
    setScrubTime(null)
  }

  useEffect(() => {
    isPointerScrubbingRef.current = false
  }, [trackKey])

  if (!activeTrack) return null

  const hasMultipleTracks = tracks.length > 1
  const canPrev = activeTrackIndex > 0
  const canNext = activeTrackIndex < tracks.length - 1
  const maxDuration = duration > 0 ? duration : 0
  const displayTime = scrubTime !== null ? scrubTime : currentTime
  const progressPercent =
    maxDuration > 0 ? Math.min(100, Math.max(0, (displayTime / maxDuration) * 100)) : 0

  return (
    <div
      role="region"
      aria-label="Passage audio player"
      className="mb-5 rounded-xl border bg-muted/40 px-3 py-2.5"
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

        <div className="relative flex h-6 min-w-0 flex-1 items-center">
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none h-[3px] rounded-full bg-primary',
              isPlaying && 'animate-scrubber-pulse',
            )}
            style={{ width: `max(0px, calc(${progressPercent}% - 6px))` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
            style={{ left: `clamp(1px, ${progressPercent}%, calc(100% - 1px))` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none ml-auto h-[3px] rounded-full bg-foreground/15"
            style={{ width: `max(0px, calc(${100 - progressPercent}% - 6px))` }}
          />
          <input
            type="range"
            min={0}
            max={maxDuration || 100}
            step={5}
            value={maxDuration > 0 ? Math.min(displayTime, maxDuration) : 0}
            disabled={maxDuration <= 0}
            aria-valuetext={
              maxDuration > 0
                ? `${formatAudioTime(displayTime)} of ${formatAudioTime(maxDuration)}`
                : 'Audio loading'
            }
            onPointerDown={() => {
              if (maxDuration > 0) {
                isPointerScrubbingRef.current = true
                setScrubTime(currentTime)
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onChange={(e) => {
              const next = Number(e.target.value)
              if (isPointerScrubbingRef.current) {
                setScrubTime(next)
              }
              onSeek(next)
            }}
            onPointerUp={() => {
              isPointerScrubbingRef.current = false
              setScrubTime(null)
            }}
            onPointerCancel={() => {
              isPointerScrubbingRef.current = false
              setScrubTime(null)
            }}
            onBlur={() => {
              isPointerScrubbingRef.current = false
              setScrubTime(null)
            }}
            aria-label="Audio progress"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground"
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

      {hasMultipleTracks && (
        <div className="mt-1.5 flex items-center justify-center gap-1 border-t border-border/60 pt-1.5 text-xs">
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

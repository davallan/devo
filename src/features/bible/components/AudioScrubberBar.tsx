import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

function formatScrubberTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface AudioScrubberBarProps {
  trackKey: string
  currentTime: number
  duration: number
  isPlaying: boolean
  ariaLabel: string
  onSeek: (seconds: number) => void
  onScrubTimeChange?: (scrubTime: number | null) => void
  className?: string
}

/** Shared audio progress scrubber with a GPU-composited shimmering played bar. */
export function AudioScrubberBar({
  trackKey,
  currentTime,
  duration,
  isPlaying,
  ariaLabel,
  onSeek,
  onScrubTimeChange,
  className,
}: AudioScrubberBarProps) {
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const isPointerScrubbingRef = useRef(false)
  const [prevTrackKey, setPrevTrackKey] = useState(trackKey)

  if (prevTrackKey !== trackKey) {
    setPrevTrackKey(trackKey)
    setScrubTime(null)
  }

  useEffect(() => {
    isPointerScrubbingRef.current = false
  }, [trackKey])

  const updateScrubTime = (next: number | null) => {
    setScrubTime(next)
    onScrubTimeChange?.(next)
  }

  const maxDuration = duration > 0 ? duration : 0
  const displayTime = scrubTime !== null ? scrubTime : currentTime
  const progressPercent =
    maxDuration > 0 ? Math.min(100, Math.max(0, (displayTime / maxDuration) * 100)) : 0

  return (
    <div className={cn('relative flex h-8 min-w-0 flex-1 items-center sm:h-6', className)}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-primary"
        style={{
          clipPath: `inset(0 calc(${100 - progressPercent}% + 6px) 0 0 round 9999px)`,
        }}
      >
        {isPlaying && (
          <span className="animate-scrubber-shimmer pointer-events-none absolute inset-y-0 left-0 w-full" />
        )}
      </div>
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
        aria-label={ariaLabel}
        aria-valuetext={
          maxDuration > 0
            ? `${formatScrubberTime(displayTime)} of ${formatScrubberTime(maxDuration)}`
            : 'Audio loading'
        }
        onPointerDown={() => {
          if (maxDuration > 0) {
            isPointerScrubbingRef.current = true
            updateScrubTime(currentTime)
          }
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onChange={(e) => {
          const next = Number(e.target.value)
          if (isPointerScrubbingRef.current) {
            updateScrubTime(next)
          }
          onSeek(next)
        }}
        onPointerUp={() => {
          isPointerScrubbingRef.current = false
          updateScrubTime(null)
        }}
        onPointerCancel={() => {
          isPointerScrubbingRef.current = false
          updateScrubTime(null)
        }}
        onBlur={() => {
          isPointerScrubbingRef.current = false
          updateScrubTime(null)
        }}
        className="absolute inset-0 m-0 h-full w-full cursor-pointer touch-pan-x opacity-0 disabled:cursor-default"
      />
    </div>
  )
}

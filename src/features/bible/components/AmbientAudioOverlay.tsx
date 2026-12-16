import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react'
import { AmbientGradientBackdrop } from '@/components/shared/AmbientGradientBackdrop'
import { DevoLogo } from '@/components/shared/DevoLogo'
import { Button } from '@/components/ui/button'
import { usePassageAudio, usePassageAudioProgress } from '@/contexts/passage-audio-context'
import { hapticTap } from '@/lib/haptics'
import { lockBodyScroll } from '@/lib/scrollLock'
import { cn } from '@/lib/utils'

const WAVEFORM_BARS = [
  { height: 22, delayMs: 0 },
  { height: 34, delayMs: 140 },
  { height: 48, delayMs: 280 },
  { height: 30, delayMs: 420 },
  { height: 54, delayMs: 180 },
  { height: 36, delayMs: 320 },
  { height: 46, delayMs: 80 },
  { height: 28, delayMs: 240 },
  { height: 20, delayMs: 380 },
] as const

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function AmbientAudioOverlay() {
  const {
    isOpen,
    activeTrack,
    activeReaderLabel,
    isPlaying,
    isLoading,
    error,
    ambientActive,
    dismissAmbient,
    togglePlayPause,
    seek,
    skipBy,
    retry,
  } = usePassageAudio()
  const { currentTime, duration } = usePassageAudioProgress()
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const isPointerScrubbingRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const isVisible = ambientActive && isOpen && Boolean(activeTrack)
  const trackKey = activeTrack ? `${activeTrack.bookId}:${activeTrack.chapterNumber}` : ''
  const [prevSessionKey, setPrevSessionKey] = useState('')
  const sessionKey = isVisible ? trackKey : ''
  if (prevSessionKey !== sessionKey) {
    setPrevSessionKey(sessionKey)
    setScrubTime(null)
  }

  useEffect(() => {
    isPointerScrubbingRef.current = false
  }, [sessionKey])

  useEffect(() => {
    if (!isVisible) return

    const unlockScroll = lockBodyScroll()
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const rafId = window.requestAnimationFrame(() => {
      dialogRef.current?.focus()
    })

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismissAmbient()
        return
      }
      if (e.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        e.preventDefault()
        dialog.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !dialog.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', onKeyDown, true)
      unlockScroll()
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus()
      }
    }
  }, [isVisible, dismissAmbient])

  if (!isVisible || !activeTrack) return null

  const maxDuration = duration > 0 ? duration : 0
  const displayTime = scrubTime !== null ? scrubTime : currentTime
  const progressPercent =
    maxDuration > 0 ? Math.min(100, Math.max(0, (displayTime / maxDuration) * 100)) : 0

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Ambient audio player for ${activeTrack.label}`}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden overscroll-none touch-none bg-background/90 px-6 pt-safe pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-foreground backdrop-blur-xl animate-ambient-enter focus:outline-none"
    >
      <AmbientGradientBackdrop variant="overlay" paused={!isPlaying} />

      <div className="relative z-10 flex items-center gap-2 pt-6 text-xs font-medium uppercase tracking-widest text-muted-foreground">
        <DevoLogo className="h-5 w-5 opacity-80" />
        <span>Ambient Listening</span>
      </div>

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-8 animate-ambient-content-enter">
        <div className="space-y-1.5 text-center">
          <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            {activeTrack.label}
          </h2>
          {activeReaderLabel && (
            <p className="text-sm text-muted-foreground">{activeReaderLabel}</p>
          )}
        </div>

        <div
          aria-hidden="true"
          className="flex h-14 items-center justify-center gap-1.5"
        >
          {WAVEFORM_BARS.map((bar, idx) => (
            <span
              key={idx}
              style={{
                height: `${bar.height}px`,
                animationDelay: `${bar.delayMs}ms`,
              }}
              className={cn(
                'w-1 rounded-full bg-primary/80 transition-transform duration-300',
                isPlaying ? 'animate-ambient-wave' : 'scale-y-[0.25] opacity-40',
              )}
            />
          ))}
        </div>

        <div className="w-full space-y-4">
          <div className="space-y-1.5">
            <div className="relative flex h-6 w-full items-center">
              <div
                aria-hidden="true"
                className="pointer-events-none h-[3px] rounded-full bg-primary"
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
                aria-label="Seek ambient audio"
                aria-valuetext={
                  maxDuration > 0
                    ? `${formatTime(displayTime)} of ${formatTime(maxDuration)}`
                    : 'Audio loading'
                }
                onPointerDown={() => {
                  if (maxDuration > 0) {
                    isPointerScrubbingRef.current = true
                    setScrubTime(currentTime)
                  }
                }}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  if (isPointerScrubbingRef.current) {
                    setScrubTime(val)
                  }
                  seek(val)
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
                className="absolute inset-0 m-0 h-full w-full cursor-pointer touch-pan-x opacity-0 disabled:cursor-not-allowed"
              />
            </div>

            <div className="flex items-center justify-between text-xs tabular-nums text-muted-foreground">
              <span>{formatTime(displayTime)}</span>
              <span>{maxDuration > 0 ? formatTime(maxDuration) : '--:--'}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-4">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full text-muted-foreground"
              onClick={() => {
                hapticTap()
                skipBy(-15)
              }}
              aria-label="Rewind 15 seconds"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="default"
              size="icon"
              className="h-12 w-12 rounded-full shadow-md"
              onClick={() => {
                hapticTap()
                togglePlayPause()
              }}
              aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause audio' : 'Play audio'}
            >
              {isLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 translate-x-[1px]" />
              )}
            </Button>

            <span className="h-10 w-10 shrink-0" aria-hidden="true" />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => {
                  hapticTap()
                  retry()
                }}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium underline underline-offset-2"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          hapticTap()
          dismissAmbient()
        }}
        className="relative z-10 text-muted-foreground hover:text-foreground"
      >
        Dismiss
      </Button>
    </div>,
    document.body,
  )
}

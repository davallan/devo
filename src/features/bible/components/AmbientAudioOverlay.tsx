import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Pause, Play, RefreshCw, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { AmbientGradientBackdrop } from '@/components/shared/AmbientGradientBackdrop'
import { DevoLogo } from '@/components/shared/DevoLogo'
import {
  BottomDrawer,
  BottomDrawerContent,
  BottomDrawerDescription,
  BottomDrawerTitle,
} from '@/components/ui/bottom-drawer'
import { Button } from '@/components/ui/button'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import {
  AUDIO_SPEED_OPTIONS,
  usePassageAudio,
  usePassageAudioProgress,
} from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { getAudioReaderLabel, resolveReaderForChapter } from '@/features/bible/lib/bsbApi'
import { useIsMobile } from '@/hooks/useIsMobile'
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

const READER_ORDER = ['souer', 'hays', 'david', 'gilbert']

const PLAYBACK_SPEED_OPTIONS: ReadonlyArray<SegmentedControlOption<number>> =
  AUDIO_SPEED_OPTIONS.map((rate) => ({
    value: rate,
    label: `${rate}×`,
  }))

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface AmbientSettingsBodyProps {
  availableReaders: string[]
  activeReader: string | null
  playbackRate: number
  onChangeReader: (reader: string) => void
  onChangePlaybackRate: (rate: number) => void
}

function AmbientSettingsBody({
  availableReaders,
  activeReader,
  playbackRate,
  onChangeReader,
  onChangePlaybackRate,
}: AmbientSettingsBodyProps) {
  return (
    <div className="space-y-4">
      {availableReaders.length > 0 && (
        <div className="space-y-2">
          <span className="block text-sm font-medium leading-none">Narrator</span>
          <div className="grid grid-cols-1 gap-2">
            {availableReaders.map((readerId) => {
              const selected = activeReader === readerId
              return (
                <button
                  key={readerId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    hapticTap()
                    onChangeReader(readerId)
                  }}
                  className={cn(
                    'cursor-pointer whitespace-nowrap rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'text-foreground hover:bg-accent/50',
                  )}
                >
                  {getAudioReaderLabel(readerId)}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <SegmentedControl
        label="Playback Speed"
        size="sm"
        options={PLAYBACK_SPEED_OPTIONS}
        value={playbackRate}
        onChange={onChangePlaybackRate}
      />
    </div>
  )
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
  const { readingSettings, updateReadingSettings } = usePreferences()
  const isMobile = useIsMobile()

  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const isPointerScrubbingRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const drawerContentRef = useRef<HTMLDivElement | null>(null)
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const settingsOpenRef = useRef(settingsOpen)

  useEffect(() => {
    settingsOpenRef.current = settingsOpen
  }, [settingsOpen])

  const isVisible = ambientActive && isOpen && Boolean(activeTrack)
  const trackKey = activeTrack ? `${activeTrack.bookId}:${activeTrack.chapterNumber}` : ''
  const [prevSessionKey, setPrevSessionKey] = useState('')
  const sessionKey = isVisible ? trackKey : ''
  if (prevSessionKey !== sessionKey) {
    setPrevSessionKey(sessionKey)
    setScrubTime(null)
  }

  const [prevVisible, setPrevVisible] = useState(isVisible)
  if (prevVisible !== isVisible) {
    setPrevVisible(isVisible)
    if (!isVisible) {
      setSettingsOpen(false)
    }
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
        if (settingsOpenRef.current) {
          setSettingsOpen(false)
          settingsTriggerRef.current?.focus()
          return
        }
        dismissAmbient()
        return
      }
      if (e.key !== 'Tab') return

      const container =
        isMobile && settingsOpenRef.current && drawerContentRef.current
          ? drawerContentRef.current
          : dialogRef.current
      if (!container) return
      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        e.preventDefault()
        container.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === first || active === container || !container.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !container.contains(active)) {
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
  }, [isVisible, isMobile, dismissAmbient])

  const availableReaders = useMemo(() => {
    if (!activeTrack) return []
    const keys = Object.keys(activeTrack.audioLinks)
    return [...keys].sort((a, b) => {
      const ia = READER_ORDER.indexOf(a.toLowerCase())
      const ib = READER_ORDER.indexOf(b.toLowerCase())
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
  }, [activeTrack])

  if (!isVisible || !activeTrack) return null

  const activeReader = resolveReaderForChapter(
    activeTrack.audioLinks,
    readingSettings.audioReader,
  )

  const maxDuration = duration > 0 ? duration : 0
  const displayTime = scrubTime !== null ? scrubTime : currentTime
  const progressPercent =
    maxDuration > 0 ? Math.min(100, Math.max(0, (displayTime / maxDuration) * 100)) : 0

  const settingsBody = (
    <AmbientSettingsBody
      availableReaders={availableReaders}
      activeReader={activeReader}
      playbackRate={readingSettings.audioPlaybackRate}
      onChangeReader={(audioReader) => void updateReadingSettings({ audioReader })}
      onChangePlaybackRate={(audioPlaybackRate) =>
        void updateReadingSettings({ audioPlaybackRate })
      }
    />
  )

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Ambient audio player for ${activeTrack.label}`}
      className="fixed inset-0 z-50 overflow-hidden overscroll-none bg-background/90 text-foreground backdrop-blur-xl animate-ambient-enter focus:outline-none"
    >
      <AmbientGradientBackdrop variant="overlay" />

      <div className="relative z-10 flex h-full w-full flex-col items-center justify-between overflow-y-auto overscroll-contain touch-pan-y px-6 pt-safe pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex shrink-0 items-center gap-2 pt-4 text-xs font-medium uppercase tracking-widest text-muted-foreground sm:pt-5">
          <DevoLogo className="h-5 w-5 opacity-80" />
          <span>Ambient Listening</span>
        </div>

        <div
          className={cn(
            'my-auto flex w-full max-w-sm flex-col items-center py-4 animate-ambient-content-enter transition-[gap] duration-250',
            !isMobile && settingsOpen ? 'gap-4' : 'gap-6 sm:gap-8',
          )}
        >
          <div className="space-y-1 text-center">
            <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              {activeTrack.label}
            </h2>
            {activeReaderLabel && (
              <p className="text-sm text-muted-foreground">{activeReaderLabel}</p>
            )}
          </div>

          <div
            aria-hidden="true"
            className={cn(
              'flex items-center justify-center gap-1.5 transition-[height,transform] duration-250',
              !isMobile && settingsOpen ? 'h-9 scale-75' : 'h-14 scale-100',
            )}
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

          <div className="w-full space-y-3 sm:space-y-4">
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

              <div className="relative flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-0 rounded-full bg-primary/25 transition-opacity duration-500',
                    isPlaying && !isLoading
                      ? 'animate-ambient-play-aura opacity-100'
                      : 'scale-110 opacity-0',
                  )}
                />
                <Button
                  type="button"
                  variant="default"
                  size="icon"
                  className="relative h-14 w-14 rounded-full bg-[linear-gradient(145deg,var(--primary)_0%,color-mix(in_srgb,var(--primary)_78%,var(--foreground))_100%)] text-primary-foreground shadow-[0_8px_24px_-4px_color-mix(in_srgb,var(--primary)_50%,transparent)] ring-1 ring-inset ring-white/25 transition-all duration-200 hover:scale-[1.04] hover:shadow-[0_10px_28px_-4px_color-mix(in_srgb,var(--primary)_60%,transparent)] active:scale-95"
                  onClick={() => {
                    hapticTap()
                    togglePlayPause()
                  }}
                  aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause audio' : 'Play audio'}
                >
                  <Loader2
                    className={cn(
                      'absolute h-5 w-5 animate-spin transition-all duration-200',
                      isLoading ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
                    )}
                  />
                  <Pause
                    className={cn(
                      'absolute h-5 w-5 fill-current transition-all duration-200',
                      !isLoading && isPlaying ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
                    )}
                  />
                  <Play
                    className={cn(
                      'absolute h-5 w-5 translate-x-[1.5px] fill-current transition-all duration-200',
                      !isLoading && !isPlaying ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
                    )}
                  />
                </Button>
              </div>

              <Button
                ref={settingsTriggerRef}
                type="button"
                variant={settingsOpen ? 'secondary' : 'ghost'}
                size="icon"
                className="h-10 w-10 rounded-full text-muted-foreground"
                aria-label="Ambient audio settings"
                aria-expanded={settingsOpen}
                aria-controls={isMobile ? undefined : 'ambient-inline-settings'}
                onClick={() => {
                  hapticTap()
                  setSettingsOpen((prev) => !prev)
                }}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </Button>
            </div>

            {!isMobile && (
              <div
                id="ambient-inline-settings"
                aria-hidden={!settingsOpen}
                inert={!settingsOpen}
                className={cn(
                  'grid transition-[grid-template-rows,opacity,margin] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                  settingsOpen
                    ? 'mt-4 grid-rows-[1fr] opacity-100'
                    : 'pointer-events-none !mt-0 grid-rows-[0fr] opacity-0',
                )}
              >
                <div className="overflow-hidden">
                  <div className="rounded-xl border border-border/80 bg-card/85 p-3.5 backdrop-blur-md dark:border-foreground/15">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Playback Settings
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap()
                          setSettingsOpen(false)
                          settingsTriggerRef.current?.focus()
                        }}
                        aria-label="Close playback settings"
                        className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {settingsBody}
                  </div>
                </div>
              </div>
            )}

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
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          Dismiss
        </Button>
      </div>

      {isMobile && settingsOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSettingsOpen(false)}
          className="fixed inset-0 z-[55] bg-black/25"
        />
      )}

      {isMobile && (
        <BottomDrawer modal={false} open={settingsOpen} onOpenChange={setSettingsOpen}>
          <BottomDrawerContent ref={drawerContentRef} className="z-[60]">
            <BottomDrawerTitle>Playback Settings</BottomDrawerTitle>
            <BottomDrawerDescription className="mb-4">
              Adjust narrator and playback speed.
            </BottomDrawerDescription>
            {settingsBody}
          </BottomDrawerContent>
        </BottomDrawer>
      )}
    </div>,
    document.body,
  )
}

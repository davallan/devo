import { useEffect, useRef, useState } from 'react'
import { Loader2, Square, Volume2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import { usePreferences } from '@/contexts/preferences-context'
import { AUDIO_SPEED_OPTIONS } from '@/features/bible/hooks/usePassageAudio'
import { getAudioReaderLabel } from '@/features/bible/lib/bsbApi'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const BSB_AUDIO_READERS = ['souer', 'hays', 'david'] as const
type BsbAudioReader = (typeof BSB_AUDIO_READERS)[number]

const JOHN_3_16_SAMPLES: Record<BsbAudioReader, { url: string; start: number; end: number }> = {
  souer: {
    url: 'https://audio.bible.helloao.org/api/BSB/JHN/3/audio/souer.mp3',
    start: 106.7,
    end: 115.6,
  },
  hays: {
    url: 'https://audio.bible.helloao.org/api/BSB/JHN/3/audio/hays.mp3',
    start: 122.4,
    end: 132.9,
  },
  david: {
    url: 'https://audio.bible.helloao.org/api/BSB/JHN/3/audio/david.mp3',
    start: 118.2,
    end: 128.6,
  },
}

const SPEED_OPTIONS: ReadonlyArray<SegmentedControlOption<number>> = AUDIO_SPEED_OPTIONS.map(
  (rate) => ({
    value: rate,
    label: `${rate}×`,
  }),
)

export function AudioSection() {
  const { readingSettings, updateReadingSettings } = usePreferences()
  const selectedReader: BsbAudioReader =
    readingSettings.audioReader === 'hays' || readingSettings.audioReader === 'david'
      ? readingSettings.audioReader
      : 'souer'

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const sampleEndRef = useRef<number>(JOHN_3_16_SAMPLES[selectedReader].end)
  const playbackRateRef = useRef<number>(readingSettings.audioPlaybackRate)

  const [sampleState, setSampleState] = useState<'idle' | 'loading' | 'playing'>('idle')

  useEffect(() => {
    playbackRateRef.current = readingSettings.audioPlaybackRate
    if (audioRef.current) {
      audioRef.current.playbackRate = readingSettings.audioPlaybackRate
    }
  }, [readingSettings.audioPlaybackRate])

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      if (audio) {
        audio.pause()
      }
    }
  }, [])

  const stopSample = () => {
    const audio = audioRef.current
    pendingSeekRef.current = null
    if (audio) {
      audio.pause()
    }
    setSampleState('idle')
  }

  const playSample = (reader: BsbAudioReader, rate: number) => {
    const audio = audioRef.current
    if (!audio) return
    const sample = JOHN_3_16_SAMPLES[reader]
    sampleEndRef.current = sample.end
    playbackRateRef.current = rate

    if (audio.src !== sample.url) {
      pendingSeekRef.current = sample.start
      audio.src = sample.url
      audio.load()
    } else {
      pendingSeekRef.current = null
      audio.currentTime = sample.start
    }

    audio.playbackRate = rate
    setSampleState('loading')
    const playPromise = audio.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setSampleState('idle')
      })
    }
  }

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Audio</CardTitle>
        <CardDescription>Choose your preferred narrator and playback speed.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <audio
          ref={audioRef}
          preload="none"
          onLoadedMetadata={(e) => {
            const el = e.currentTarget
            el.playbackRate = playbackRateRef.current
            if (pendingSeekRef.current !== null) {
              el.currentTime = pendingSeekRef.current
              pendingSeekRef.current = null
            }
          }}
          onPlaying={(e) => {
            e.currentTarget.playbackRate = playbackRateRef.current
            setSampleState('playing')
          }}
          onWaiting={() => setSampleState('loading')}
          onTimeUpdate={(e) => {
            if (e.currentTarget.currentTime >= sampleEndRef.current) {
              e.currentTarget.pause()
              setSampleState('idle')
            }
          }}
          onEnded={() => setSampleState('idle')}
          onError={() => setSampleState('idle')}
        />

        <div className="space-y-2.5">
          <span className="block text-sm font-medium leading-none">Narrator</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {BSB_AUDIO_READERS.map((readerId) => {
              const selected = selectedReader === readerId
              return (
                <button
                  key={readerId}
                  type="button"
                  onClick={() => {
                    hapticTap()
                    void updateReadingSettings({ audioReader: readerId })
                    playSample(readerId, readingSettings.audioPlaybackRate)
                  }}
                  className={cn(
                    'cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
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

        <SegmentedControl
          label="Playback Speed"
          options={SPEED_OPTIONS}
          value={readingSettings.audioPlaybackRate}
          onChange={(audioPlaybackRate) => {
            void updateReadingSettings({ audioPlaybackRate })
            playSample(selectedReader, audioPlaybackRate)
          }}
        />

        {sampleState !== 'idle' && (
          <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              {sampleState === 'loading' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-primary" />
              )}
              <span>
                {sampleState === 'loading' ? 'Loading' : 'Playing'} John 3:16 sample (
                {getAudioReaderLabel(selectedReader)}, {readingSettings.audioPlaybackRate}×)…
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                hapticTap()
                stopSample()
              }}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground hover:underline"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

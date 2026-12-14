import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChapterAudioTimingsQuery } from '@/features/bible/hooks/useDayReadings'
import {
  type BsbPassageResult,
  DEFAULT_AUDIO_READER_ORDER,
  getAudioReaderLabel,
  resolveReaderForChapter,
} from '@/features/bible/lib/bsbApi'

export const AUDIO_SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const

export interface AudioTrack {
  bookName: string
  bookId: string
  chapterNumber: number
  label: string
  audioLinks: Record<string, string>
  audioTimings: Record<string, string>
}

export interface ActiveAudioVerse {
  bookId: string
  chapter: number
  verse: number
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const rounded = Math.floor(seconds)
  const mins = Math.floor(rounded / 60)
  const secs = rounded % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface UsePassageAudioOptions {
  passage: BsbPassageResult | null
  passageKey: string
  preferredReader: string
  playbackRate: number
  onChangeReader: (reader: string) => void
  onChangePlaybackRate: (rate: number) => void
}

interface AudioPlaybackState {
  passageKey: string
  isOpen: boolean
  trackIndex: number
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  error: string | null
}

function createInitialState(passageKey: string): AudioPlaybackState {
  return {
    passageKey,
    isOpen: false,
    trackIndex: 0,
    isPlaying: false,
    isLoading: false,
    currentTime: 0,
    duration: 0,
    error: null,
  }
}

export function usePassageAudio({
  passage,
  passageKey,
  preferredReader,
  playbackRate,
  onChangeReader,
  onChangePlaybackRate,
}: UsePassageAudioOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [rawState, setRawState] = useState<AudioPlaybackState>(() => createInitialState(passageKey))

  const state = rawState.passageKey === passageKey ? rawState : createInitialState(passageKey)

  const patchState = useCallback(
    (patch: Partial<Omit<AudioPlaybackState, 'passageKey'>>) => {
      setRawState((prev) => {
        const base = prev.passageKey === passageKey ? prev : createInitialState(passageKey)
        return { ...base, ...patch }
      })
    },
    [passageKey],
  )

  const tracks = useMemo<AudioTrack[]>(() => {
    if (!passage) return []
    return passage.chapters
      .filter((ch) => Object.keys(ch.audioLinks).length > 0)
      .map((ch) => ({
        bookName: ch.bookName,
        bookId: ch.bookId,
        chapterNumber: ch.chapterNumber,
        label: `${ch.bookName} ${ch.chapterNumber}`,
        audioLinks: ch.audioLinks,
        audioTimings: ch.audioTimings,
      }))
  }, [passage])

  const availableReaders = useMemo(() => {
    const found = new Set<string>()
    for (const track of tracks) {
      for (const reader of Object.keys(track.audioLinks)) {
        found.add(reader)
      }
    }
    const ordered: string[] = []
    for (const candidate of DEFAULT_AUDIO_READER_ORDER) {
      if (found.has(candidate)) {
        ordered.push(candidate)
        found.delete(candidate)
      }
    }
    for (const remaining of found) {
      ordered.push(remaining)
    }
    return ordered
  }, [tracks])

  const activeTrackIndex = tracks.length > 0 ? Math.min(state.trackIndex, tracks.length - 1) : 0
  const activeTrack = tracks[activeTrackIndex] ?? null
  const activeReader = activeTrack
    ? resolveReaderForChapter(activeTrack.audioLinks, preferredReader)
    : null
  const activeUrl =
    activeTrack && activeReader ? (activeTrack.audioLinks[activeReader] ?? null) : null
  const hasAudio = tracks.length > 0

  const hasTimingFile = Boolean(
    state.isOpen && activeTrack && activeReader && activeTrack.audioTimings[activeReader],
  )

  const { data: timings } = useChapterAudioTimingsQuery(
    activeTrack?.bookId,
    activeTrack?.chapterNumber,
    activeReader ?? undefined,
    hasTimingFile,
  )

  const activeVerse = useMemo<ActiveAudioVerse | null>(() => {
    if (!state.isOpen || !activeTrack || !timings || timings.length === 0) return null
    let matchedVerse: number | null = null
    for (const item of timings) {
      if (state.currentTime >= item.startTime) {
        matchedVerse = item.verse
      } else {
        break
      }
    }
    if (matchedVerse === null) return null
    return {
      bookId: activeTrack.bookId,
      chapter: activeTrack.chapterNumber,
      verse: matchedVerse,
    }
  }, [state.isOpen, state.currentTime, activeTrack, timings])

  // Stop and clear audio element when switching date/passage or unmounting
  useEffect(() => {
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    return () => {
      if (audio) {
        audio.pause()
      }
    }
  }, [passageKey])

  // Keep playbackRate synced on the HTMLAudioElement
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  const playUrl = useCallback(
    (url: string, resetTime = false) => {
      const audio = audioRef.current
      if (!audio) return
      if (audio.src !== url) {
        audio.src = url
        audio.load()
      } else if (resetTime) {
        audio.currentTime = 0
      }
      audio.playbackRate = playbackRate
      patchState({ error: null, isLoading: true })
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') {
            patchState({ isLoading: false, isPlaying: false })
            return
          }
          patchState({
            isLoading: false,
            isPlaying: false,
            error: 'Unable to play audio for this chapter.',
          })
        })
      }
    },
    [playbackRate, patchState],
  )

  const openAndPlay = useCallback(() => {
    const track = tracks[activeTrackIndex] ?? tracks[0]
    if (!track) return
    const reader = resolveReaderForChapter(track.audioLinks, preferredReader)
    const url = reader ? track.audioLinks[reader] : null
    if (!url) return

    patchState({ isOpen: true, trackIndex: activeTrackIndex })
    playUrl(url)
  }, [tracks, activeTrackIndex, preferredReader, patchState, playUrl])

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !activeUrl) return
    if (!state.isOpen) {
      openAndPlay()
      return
    }
    if (audio.paused) {
      playUrl(activeUrl)
    } else {
      audio.pause()
    }
  }, [activeUrl, state.isOpen, openAndPlay, playUrl])

  const close = useCallback(() => {
    const audio = audioRef.current
    if (audio) {
      audio.pause()
    }
    patchState({
      isOpen: false,
      isPlaying: false,
      isLoading: false,
      error: null,
    })
  }, [patchState])

  const selectTrack = useCallback(
    (nextIndex: number, autoPlay = true) => {
      if (nextIndex < 0 || nextIndex >= tracks.length) return
      const nextTrack = tracks[nextIndex]
      const reader = resolveReaderForChapter(nextTrack.audioLinks, preferredReader)
      const url = reader ? nextTrack.audioLinks[reader] : null
      patchState({
        isOpen: true,
        trackIndex: nextIndex,
        currentTime: 0,
        duration: 0,
        error: null,
        isPlaying: autoPlay && Boolean(url),
      })
      if (!url) return
      if (autoPlay) {
        playUrl(url, true)
      } else if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = url
        audioRef.current.load()
      }
    },
    [tracks, preferredReader, patchState, playUrl],
  )

  const prevTrack = useCallback(() => {
    if (activeTrackIndex > 0) {
      selectTrack(activeTrackIndex - 1, state.isPlaying || state.isOpen)
    }
  }, [activeTrackIndex, selectTrack, state.isPlaying, state.isOpen])

  const nextTrack = useCallback(() => {
    if (activeTrackIndex < tracks.length - 1) {
      selectTrack(activeTrackIndex + 1, state.isPlaying || state.isOpen)
    }
  }, [activeTrackIndex, tracks.length, selectTrack, state.isPlaying, state.isOpen])

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current
      if (!audio) return
      const maxTime = Number.isFinite(audio.duration) ? audio.duration : state.duration
      const clamped = Math.max(0, Math.min(seconds, maxTime || seconds))
      audio.currentTime = clamped
      patchState({ currentTime: clamped })
    },
    [state.duration, patchState],
  )

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current
      if (!audio) return
      seek((audio.currentTime || 0) + deltaSeconds)
    },
    [seek],
  )

  const cyclePlaybackRate = useCallback(() => {
    const currentIdx = AUDIO_SPEED_OPTIONS.indexOf(
      playbackRate as (typeof AUDIO_SPEED_OPTIONS)[number],
    )
    const nextRate = AUDIO_SPEED_OPTIONS[(currentIdx + 1) % AUDIO_SPEED_OPTIONS.length] ?? 1
    onChangePlaybackRate(nextRate)
  }, [playbackRate, onChangePlaybackRate])

  const selectReader = useCallback(
    (reader: string) => {
      onChangeReader(reader)
      if (!activeTrack) return
      const nextUrl = activeTrack.audioLinks[reader]
      if (!nextUrl) return
      const shouldAutoPlay = state.isPlaying
      const audio = audioRef.current
      patchState({ currentTime: 0, duration: 0, error: null })
      if (shouldAutoPlay) {
        playUrl(nextUrl, true)
      } else if (audio) {
        audio.pause()
        audio.src = nextUrl
        audio.load()
      }
    },
    [onChangeReader, activeTrack, state.isPlaying, patchState, playUrl],
  )

  const retry = useCallback(() => {
    if (!activeUrl) return
    playUrl(activeUrl)
  }, [activeUrl, playUrl])

  // Attach MediaSession metadata and lock-screen action handlers when active
  useEffect(() => {
    if (
      !state.isOpen ||
      !activeTrack ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return
    }
    const ms = navigator.mediaSession
    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: activeTrack.label,
        artist: activeReader ? `BSB · ${getAudioReaderLabel(activeReader)}` : 'Berean Standard Bible',
        album: 'Devo',
      })
    }
    ms.playbackState = state.isPlaying ? 'playing' : 'paused'

    ms.setActionHandler('play', () => {
      if (activeUrl) playUrl(activeUrl)
    })
    ms.setActionHandler('pause', () => {
      audioRef.current?.pause()
    })
    ms.setActionHandler('seekbackward', () => skipBy(-15))
    ms.setActionHandler('seekforward', () => skipBy(15))
    ms.setActionHandler(
      'previoustrack',
      activeTrackIndex > 0 ? () => selectTrack(activeTrackIndex - 1, true) : null,
    )
    ms.setActionHandler(
      'nexttrack',
      activeTrackIndex < tracks.length - 1 ? () => selectTrack(activeTrackIndex + 1, true) : null,
    )

    return () => {
      ms.setActionHandler('play', null)
      ms.setActionHandler('pause', null)
      ms.setActionHandler('seekbackward', null)
      ms.setActionHandler('seekforward', null)
      ms.setActionHandler('previoustrack', null)
      ms.setActionHandler('nexttrack', null)
    }
  }, [
    state.isOpen,
    state.isPlaying,
    activeTrack,
    activeReader,
    activeUrl,
    activeTrackIndex,
    tracks.length,
    playUrl,
    skipBy,
    selectTrack,
  ])

  const audioElementProps = {
    ref: audioRef,
    preload: 'none' as const,
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const el = e.currentTarget
      el.playbackRate = playbackRate
      patchState({ duration: Number.isFinite(el.duration) ? el.duration : 0 })
    },
    onDurationChange: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const el = e.currentTarget
      patchState({ duration: Number.isFinite(el.duration) ? el.duration : 0 })
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      patchState({ currentTime: e.currentTarget.currentTime || 0 })
    },
    onWaiting: () => patchState({ isLoading: true }),
    onCanPlay: () => patchState({ isLoading: false }),
    onPlaying: () => {
      patchState({ isLoading: false, isPlaying: true, error: null })
    },
    onPause: () => {
      patchState({ isLoading: false, isPlaying: false })
    },
    onEnded: () => {
      patchState({ isLoading: false })
      if (activeTrackIndex < tracks.length - 1) {
        selectTrack(activeTrackIndex + 1, true)
      } else {
        patchState({ isPlaying: false })
      }
    },
    onError: () => {
      if (!audioRef.current?.getAttribute('src')) return
      patchState({
        isLoading: false,
        isPlaying: false,
        error: 'Could not load chapter audio.',
      })
    },
  }

  return {
    hasAudio,
    isOpen: state.isOpen,
    isPlaying: state.isPlaying,
    isLoading: state.isLoading,
    currentTime: state.currentTime,
    duration: state.duration,
    error: state.error,
    tracks,
    activeTrackIndex,
    activeTrack,
    activeReader,
    availableReaders,
    activeVerse,
    playbackRate,
    audioElementProps,
    openAndPlay,
    togglePlayPause,
    close,
    selectTrack,
    prevTrack,
    nextTrack,
    seek,
    skipBy,
    cyclePlaybackRate,
    selectReader,
    retry,
  }
}

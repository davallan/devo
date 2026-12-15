import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type ActiveAudioVerse,
  type AudioTrack,
  PassageAudioContext,
  PassageAudioProgressContext,
} from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import {
  type BsbPassageResult,
  type VerseTiming,
  fetchChapterAudioTimings,
  getAudioReaderLabel,
  resolveReaderForChapter,
} from '@/features/bible/lib/bsbApi'

function buildTracks(passage: BsbPassageResult): AudioTrack[] {
  return passage.chapters
    .filter((ch) => Object.keys(ch.audioLinks).length > 0)
    .map((ch) => ({
      bookName: ch.bookName,
      bookId: ch.bookId,
      chapterNumber: ch.chapterNumber,
      label: `${ch.bookName} ${ch.chapterNumber}`,
      audioLinks: ch.audioLinks,
      audioTimingReaders: ch.audioTimingReaders,
    }))
}

function setMediaSessionAction(
  ms: MediaSession,
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null,
): void {
  try {
    ms.setActionHandler(action, handler)
  } catch {
    // Unsupported MediaSession action on this browser
  }
}

export function PassageAudioProvider({ children }: { children: React.ReactNode }) {
  const { readingSettings } = usePreferences()
  const preferredReader = readingSettings.audioReader
  const playbackRate = readingSettings.audioPlaybackRate

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const playRequestIdRef = useRef(0)
  const timingsCacheRef = useRef<Map<string, VerseTiming[] | null>>(new Map())

  const [isOpen, setIsOpen] = useState(false)
  const [passageKey, setPassageKey] = useState<string | null>(null)
  const [tracks, setTracks] = useState<AudioTrack[]>([])
  const [activeTrackIndex, setActiveTrackIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [pendingAutoplayKey, setPendingAutoplayKey] = useState<string | null>(null)
  const [timingsState, setTimingsState] = useState<{
    key: string
    verses: VerseTiming[] | null
  } | null>(null)

  const activeTrack = tracks[activeTrackIndex] ?? null
  const activeReader = activeTrack
    ? resolveReaderForChapter(activeTrack.audioLinks, preferredReader)
    : null
  const activeUrl =
    activeTrack && activeReader ? (activeTrack.audioLinks[activeReader] ?? null) : null
  const hasApiTimings = Boolean(
    activeTrack && activeReader && activeTrack.audioTimingReaders?.includes(activeReader),
  )
  const canLoadTimings =
    isOpen &&
    Boolean(activeTrack && activeReader) &&
    (hasApiTimings || activeReader?.toLowerCase() === 'hays')
  const activeTimingsKey =
    canLoadTimings && activeTrack && activeReader
      ? `${activeTrack.bookId}:${activeTrack.chapterNumber}:${activeReader}`
      : null

  useEffect(() => {
    if (!activeTimingsKey || !activeTrack || !activeReader) return
    let cancelled = false

    const cached = timingsCacheRef.current.get(activeTimingsKey)
    if (cached !== undefined) {
      void Promise.resolve(cached).then((verses) => {
        if (!cancelled) {
          setTimingsState({ key: activeTimingsKey, verses })
        }
      })
      return () => {
        cancelled = true
      }
    }

    void fetchChapterAudioTimings(
      activeTrack.bookId,
      activeTrack.chapterNumber,
      activeReader,
      hasApiTimings,
    ).then((verses) => {
      timingsCacheRef.current.set(activeTimingsKey, verses)
      if (!cancelled) {
        setTimingsState({ key: activeTimingsKey, verses })
      }
    })

    return () => {
      cancelled = true
    }
  }, [activeTimingsKey, activeTrack, activeReader, hasApiTimings])

  const activeTimings =
    activeTimingsKey && timingsState?.key === activeTimingsKey ? timingsState.verses : null

  const activeVerse = useMemo<ActiveAudioVerse | null>(() => {
    if (!isOpen || !activeTrack || !activeTimings || activeTimings.length === 0) return null
    let matchedVerse: number | null = null
    for (const entry of activeTimings) {
      if (currentTime >= entry.start) {
        matchedVerse = entry.verse
      } else {
        break
      }
    }
    if (matchedVerse === null) return null
    return {
      bookId: activeTrack.bookId,
      chapterNumber: activeTrack.chapterNumber,
      verse: matchedVerse,
    }
  }, [isOpen, activeTrack, activeTimings, currentTime])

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
      const requestId = ++playRequestIdRef.current

      if (audio.src !== url) {
        if (resetTime) pendingSeekRef.current = null
        audio.src = url
        audio.load()
      } else if (resetTime) {
        pendingSeekRef.current = null
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
          audio.currentTime = 0
        }
      }
      audio.playbackRate = playbackRate
      setError(null)
      setIsLoading(true)
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (requestId !== playRequestIdRef.current) return
          if (err instanceof DOMException && err.name === 'AbortError') return
          setIsLoading(false)
          setIsPlaying(false)
          if (err instanceof DOMException && err.name === 'NotAllowedError') return
          setError('Unable to play audio for this chapter.')
        })
      }
    },
    [playbackRate],
  )

  // Switch narrator stream if user changes preferredReader in Settings while a track is loaded
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !isOpen || !activeUrl) return
    if (audio.src === activeUrl) return
    const wasPlaying = !audio.paused
    const resumeTime = audio.currentTime || 0
    pendingSeekRef.current = resumeTime > 0 ? resumeTime : null

    if (wasPlaying) {
      playUrl(activeUrl, false)
    } else {
      playRequestIdRef.current += 1
      audio.src = activeUrl
      audio.load()
      audio.playbackRate = playbackRate
    }
  }, [activeUrl, isOpen, playbackRate, playUrl])

  const startPassage = useCallback(
    (passage: BsbPassageResult, nextKey: string) => {
      setPendingAutoplayKey(null)
      const nextTracks = buildTracks(passage)
      if (nextTracks.length === 0) return
      const firstTrack = nextTracks[0]
      const reader = resolveReaderForChapter(firstTrack.audioLinks, preferredReader)
      const url = reader ? firstTrack.audioLinks[reader] : null
      if (!url) return

      setPassageKey(nextKey)
      setTracks(nextTracks)
      setActiveTrackIndex(0)
      setCurrentTime(0)
      setDuration(0)
      setError(null)
      setIsOpen(true)
      playUrl(url, true)
    },
    [preferredReader, playUrl],
  )

  const requestAutoplayForPassage = useCallback(
    (nextKey: string, cachedPassage?: BsbPassageResult | null) => {
      if (cachedPassage && buildTracks(cachedPassage).length > 0) {
        startPassage(cachedPassage, nextKey)
        return
      }
      setPendingAutoplayKey(nextKey)
    },
    [startPassage],
  )

  const consumePendingAutoplay = useCallback(
    (passage: BsbPassageResult, key: string) => {
      if (pendingAutoplayKey !== key) return
      startPassage(passage, key)
    },
    [pendingAutoplayKey, startPassage],
  )

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !activeUrl) return
    if (audio.paused) {
      playUrl(activeUrl)
    } else {
      playRequestIdRef.current += 1
      audio.pause()
    }
  }, [activeUrl, playUrl])

  const pause = useCallback(() => {
    playRequestIdRef.current += 1
    audioRef.current?.pause()
  }, [])

  const close = useCallback(() => {
    playRequestIdRef.current += 1
    pendingSeekRef.current = null
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    setPendingAutoplayKey(null)
    setIsOpen(false)
    setIsPlaying(false)
    setIsLoading(false)
    setCurrentTime(0)
    setDuration(0)
    setError(null)
    setPassageKey(null)
    setTracks([])
    setActiveTrackIndex(0)
  }, [])

  const selectTrack = useCallback(
    (nextIndex: number, autoPlay = true) => {
      if (nextIndex < 0 || nextIndex >= tracks.length) return
      const nextTrack = tracks[nextIndex]
      const reader = resolveReaderForChapter(nextTrack.audioLinks, preferredReader)
      const url = reader ? nextTrack.audioLinks[reader] : null
      setActiveTrackIndex(nextIndex)
      setCurrentTime(0)
      setDuration(0)
      setError(null)
      pendingSeekRef.current = null
      if (!url) return
      if (autoPlay) {
        playUrl(url, true)
      } else if (audioRef.current) {
        playRequestIdRef.current += 1
        audioRef.current.pause()
        audioRef.current.src = url
        audioRef.current.load()
        setIsPlaying(false)
      }
    },
    [tracks, preferredReader, playUrl],
  )

  const prevTrack = useCallback(() => {
    if (activeTrackIndex > 0) {
      selectTrack(activeTrackIndex - 1, isPlaying)
    }
  }, [activeTrackIndex, selectTrack, isPlaying])

  const nextTrack = useCallback(() => {
    if (activeTrackIndex < tracks.length - 1) {
      selectTrack(activeTrackIndex + 1, isPlaying)
    }
  }, [activeTrackIndex, tracks.length, selectTrack, isPlaying])

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current
      if (!audio) return
      const maxTime = Number.isFinite(audio.duration) ? audio.duration : duration
      const clamped = Math.max(0, Math.min(seconds, maxTime || seconds))
      audio.currentTime = clamped
      setCurrentTime(clamped)
    },
    [duration],
  )

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current
      if (!audio) return
      seek((audio.currentTime || 0) + deltaSeconds)
    },
    [seek],
  )

  const retry = useCallback(() => {
    if (!activeUrl) return
    playUrl(activeUrl)
  }, [activeUrl, playUrl])

  // Attach MediaSession metadata and lock-screen action handlers when active
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return
    }
    const ms = navigator.mediaSession
    if (!isOpen || !activeTrack) {
      ms.metadata = null
      ms.playbackState = 'none'
      return
    }

    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: activeTrack.label,
        artist: activeReader ? `BSB · ${getAudioReaderLabel(activeReader)}` : 'Berean Standard Bible',
        album: 'Devo',
      })
    }
    ms.playbackState = isPlaying ? 'playing' : 'paused'

    setMediaSessionAction(ms, 'play', () => {
      if (activeUrl) playUrl(activeUrl)
    })
    setMediaSessionAction(ms, 'pause', () => {
      audioRef.current?.pause()
    })
    setMediaSessionAction(ms, 'seekbackward', () => skipBy(-15))
    setMediaSessionAction(ms, 'seekforward', () => skipBy(15))
    setMediaSessionAction(
      ms,
      'previoustrack',
      activeTrackIndex > 0 ? () => selectTrack(activeTrackIndex - 1, true) : null,
    )
    setMediaSessionAction(
      ms,
      'nexttrack',
      activeTrackIndex < tracks.length - 1 ? () => selectTrack(activeTrackIndex + 1, true) : null,
    )

    return () => {
      setMediaSessionAction(ms, 'play', null)
      setMediaSessionAction(ms, 'pause', null)
      setMediaSessionAction(ms, 'seekbackward', null)
      setMediaSessionAction(ms, 'seekforward', null)
      setMediaSessionAction(ms, 'previoustrack', null)
      setMediaSessionAction(ms, 'nexttrack', null)
      ms.metadata = null
      ms.playbackState = 'none'
    }
  }, [
    isOpen,
    isPlaying,
    activeTrack,
    activeReader,
    activeUrl,
    activeTrackIndex,
    tracks.length,
    playUrl,
    skipBy,
    selectTrack,
  ])

  const controlsValue = useMemo(
    () => ({
      isOpen,
      passageKey,
      tracks,
      activeTrackIndex,
      activeTrack,
      isPlaying,
      isLoading,
      error,
      pendingAutoplayKey,
      startPassage,
      requestAutoplayForPassage,
      consumePendingAutoplay,
      togglePlayPause,
      pause,
      close,
      prevTrack,
      nextTrack,
      seek,
      skipBy,
      retry,
    }),
    [
      isOpen,
      passageKey,
      tracks,
      activeTrackIndex,
      activeTrack,
      isPlaying,
      isLoading,
      error,
      pendingAutoplayKey,
      startPassage,
      requestAutoplayForPassage,
      consumePendingAutoplay,
      togglePlayPause,
      pause,
      close,
      prevTrack,
      nextTrack,
      seek,
      skipBy,
      retry,
    ],
  )

  const progressValue = useMemo(
    () => ({ currentTime, duration, activeVerse }),
    [currentTime, duration, activeVerse],
  )

  return (
    <PassageAudioContext.Provider value={controlsValue}>
      <PassageAudioProgressContext.Provider value={progressValue}>
        <audio
          ref={audioRef}
          preload="none"
          onLoadedMetadata={(e) => {
            const el = e.currentTarget
            el.playbackRate = playbackRate
            const loadedDuration = Number.isFinite(el.duration) ? el.duration : 0
            setDuration(loadedDuration)
            if (pendingSeekRef.current !== null) {
              const clamped =
                loadedDuration > 0
                  ? Math.min(pendingSeekRef.current, loadedDuration)
                  : pendingSeekRef.current
              el.currentTime = clamped
              setCurrentTime(clamped)
              pendingSeekRef.current = null
            }
          }}
          onDurationChange={(e) => {
            const el = e.currentTarget
            setDuration(Number.isFinite(el.duration) ? el.duration : 0)
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime || 0)
          }}
          onWaiting={() => setIsLoading(true)}
          onCanPlay={() => setIsLoading(false)}
          onPlaying={() => {
            setIsLoading(false)
            setIsPlaying(true)
            setError(null)
          }}
          onPause={() => {
            setIsLoading(false)
            setIsPlaying(false)
          }}
          onEnded={() => {
            setIsLoading(false)
            if (activeTrackIndex < tracks.length - 1) {
              selectTrack(activeTrackIndex + 1, true)
            } else {
              setIsPlaying(false)
            }
          }}
          onError={() => {
            if (!audioRef.current?.getAttribute('src')) return
            setIsLoading(false)
            setIsPlaying(false)
            setError('Could not load chapter audio.')
          }}
        />
        {children}
      </PassageAudioProgressContext.Provider>
    </PassageAudioContext.Provider>
  )
}

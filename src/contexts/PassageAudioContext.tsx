import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type AudioTrack, PassageAudioContext } from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import {
  type BsbPassageResult,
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
    }))
}

export function PassageAudioProvider({ children }: { children: React.ReactNode }) {
  const { readingSettings } = usePreferences()
  const preferredReader = readingSettings.audioReader
  const playbackRate = readingSettings.audioPlaybackRate

  const audioRef = useRef<HTMLAudioElement | null>(null)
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

  const activeTrack = tracks[activeTrackIndex] ?? null
  const activeReader = activeTrack
    ? resolveReaderForChapter(activeTrack.audioLinks, preferredReader)
    : null
  const activeUrl =
    activeTrack && activeReader ? (activeTrack.audioLinks[activeReader] ?? null) : null

  // Keep playbackRate synced on the HTMLAudioElement
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  // Switch narrator stream if user changes preferredReader in Settings while a track is loaded
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !isOpen || !activeUrl) return
    if (audio.src === activeUrl) return
    const wasPlaying = !audio.paused
    const resumeTime = audio.currentTime || 0
    audio.src = activeUrl
    audio.load()
    audio.currentTime = resumeTime
    audio.playbackRate = playbackRate
    if (wasPlaying) {
      void audio.play().catch(() => {})
    }
  }, [activeUrl, isOpen, playbackRate])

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
      setError(null)
      setIsLoading(true)
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          setIsLoading(false)
          setIsPlaying(false)
          if (err instanceof DOMException && err.name === 'AbortError') return
          setError('Unable to play audio for this chapter.')
        })
      }
    },
    [playbackRate],
  )

  const startPassage = useCallback(
    (passage: BsbPassageResult, nextKey: string) => {
      const nextTracks = buildTracks(passage)
      if (nextTracks.length === 0) return
      const firstTrack = nextTracks[0]
      const reader = resolveReaderForChapter(firstTrack.audioLinks, preferredReader)
      const url = reader ? firstTrack.audioLinks[reader] : null
      if (!url) return

      setPendingAutoplayKey(null)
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
      audio.pause()
    }
  }, [activeUrl, playUrl])

  const pause = useCallback(() => {
    audioRef.current?.pause()
  }, [])

  const close = useCallback(() => {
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
      if (!url) return
      if (autoPlay) {
        playUrl(url, true)
      } else if (audioRef.current) {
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
      selectTrack(activeTrackIndex - 1, isPlaying || isOpen)
    }
  }, [activeTrackIndex, selectTrack, isPlaying, isOpen])

  const nextTrack = useCallback(() => {
    if (activeTrackIndex < tracks.length - 1) {
      selectTrack(activeTrackIndex + 1, isPlaying || isOpen)
    }
  }, [activeTrackIndex, tracks.length, selectTrack, isPlaying, isOpen])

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
    if (
      !isOpen ||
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
    ms.playbackState = isPlaying ? 'playing' : 'paused'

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

  return (
    <PassageAudioContext.Provider
      value={{
        isOpen,
        passageKey,
        tracks,
        activeTrackIndex,
        activeTrack,
        isPlaying,
        isLoading,
        currentTime,
        duration,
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
      }}
    >
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget
          el.playbackRate = playbackRate
          setDuration(Number.isFinite(el.duration) ? el.duration : 0)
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
    </PassageAudioContext.Provider>
  )
}

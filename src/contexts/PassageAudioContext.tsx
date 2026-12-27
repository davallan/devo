import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useAuth } from '@/contexts/auth-context'
import {
  type AudioTrack,
  PassageAudioContext,
  PassageAudioProgressContext,
} from '@/contexts/passage-audio-context'
import { usePreferences } from '@/contexts/preferences-context'
import { getBibleBook } from '@/features/bible/data/bibleBooks'
import { getDailyReading } from '@/features/bible/data/readingPlan'
import { bsbPassageQueryKey } from '@/features/bible/hooks/useDayReadings'
import { markPassageCompleteAndReadIds } from '@/features/bible/hooks/useReadingProgress'
import {
  type BsbPassageResult,
  fetchBsbPassage,
  getAudioReaderLabel,
  resolveReaderForChapter,
} from '@/features/bible/lib/bsbApi'
import { useWakeLock } from '@/hooks/useWakeLock'
import { parseDateKey } from '@/lib/date'

const AMBIENT_IDLE_MS = 20_000
const PAUSED_AUTO_CLOSE_MS = 90_000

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
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user, isPublicMode } = useAuth()
  const { readingSettings } = usePreferences()
  const preferredReader = readingSettings.audioReader
  const playbackRate = readingSettings.audioPlaybackRate

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const playRequestIdRef = useRef(0)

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
  const [ambientActive, setAmbientActive] = useState(false)
  const [ambientDismissed, setAmbientDismissed] = useState(false)
  const [pauseActivityTick, setPauseActivityTick] = useState(0)

  const ambientActiveRef = useRef(ambientActive)
  const ambientDismissedRef = useRef(ambientDismissed)
  const durationRef = useRef(duration)
  const wasPausedOrStoppedRef = useRef(true)
  const swappingStreamRef = useRef(false)

  useEffect(() => {
    ambientActiveRef.current = ambientActive
  }, [ambientActive])

  useEffect(() => {
    ambientDismissedRef.current = ambientDismissed
  }, [ambientDismissed])

  useEffect(() => {
    durationRef.current = duration
  }, [duration])

  const activeTrack = tracks[activeTrackIndex] ?? null
  const activeReader = activeTrack
    ? resolveReaderForChapter(activeTrack.audioLinks, preferredReader)
    : null
  const activeReaderLabel = activeReader ? getAudioReaderLabel(activeReader) : null
  const activeUrl =
    activeTrack && activeReader ? (activeTrack.audioLinks[activeReader] ?? null) : null

  useWakeLock(isOpen && isPlaying)

  // Enter ambient mode after 20s of active playback with no UI interaction or scrolling
  useEffect(() => {
    if (!isOpen || !isPlaying || ambientActive || ambientDismissed) return

    let timerId: number | null = null
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId)
      timerId = window.setTimeout(() => {
        timerId = null
        setAmbientActive(true)
      }, AMBIENT_IDLE_MS)
    }

    schedule()
    const interactionEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
      'scroll',
    ]
    for (const evt of interactionEvents) {
      window.addEventListener(evt, schedule, { passive: true, capture: true })
    }

    return () => {
      if (timerId !== null) window.clearTimeout(timerId)
      for (const evt of interactionEvents) {
        window.removeEventListener(evt, schedule, { capture: true })
      }
    }
  }, [isOpen, isPlaying, ambientActive, ambientDismissed])

  const enterAmbient = useCallback(() => {
    setAmbientDismissed(false)
    setAmbientActive(true)
  }, [])

  const dismissAmbient = useCallback(() => {
    setPendingAutoplayKey(null)
    setAmbientActive(false)
    setAmbientDismissed(true)
  }, [])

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
          swappingStreamRef.current = false
          wasPausedOrStoppedRef.current = true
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
      swappingStreamRef.current = true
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
      swappingStreamRef.current = false
      setPendingAutoplayKey(null)
      setAmbientDismissed(false)
      const nextTracks = buildTracks(passage)
      if (nextTracks.length === 0) {
        wasPausedOrStoppedRef.current = true
        setIsPlaying(false)
        setIsLoading(false)
        return
      }
      const firstTrack = nextTracks[0]
      const reader = resolveReaderForChapter(firstTrack.audioLinks, preferredReader)
      const url = reader ? firstTrack.audioLinks[reader] : null
      if (!url) {
        wasPausedOrStoppedRef.current = true
        setIsPlaying(false)
        setIsLoading(false)
        return
      }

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
      setIsPlaying(false)
      setIsLoading(true)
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
      swappingStreamRef.current = false
      wasPausedOrStoppedRef.current = true
      setPendingAutoplayKey(null)
      audio.pause()
    }
  }, [activeUrl, playUrl])

  const pause = useCallback(() => {
    playRequestIdRef.current += 1
    swappingStreamRef.current = false
    wasPausedOrStoppedRef.current = true
    setPendingAutoplayKey(null)
    audioRef.current?.pause()
  }, [])

  const close = useCallback(() => {
    playRequestIdRef.current += 1
    pendingSeekRef.current = null
    swappingStreamRef.current = false
    wasPausedOrStoppedRef.current = true
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    setPendingAutoplayKey(null)
    setAmbientActive(false)
    setAmbientDismissed(false)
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
      swappingStreamRef.current = false
      setAmbientDismissed(false)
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
        wasPausedOrStoppedRef.current = true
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

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current
    if (!audio) return
    playRequestIdRef.current += 1
    const maxTime =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationRef.current
    const clamped = Math.max(0, Math.min(seconds, maxTime || seconds))
    audio.currentTime = clamped
    setCurrentTime(clamped)
    if (audio.paused) {
      setPauseActivityTick((tick) => tick + 1)
    }
  }, [])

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

  // Close audio player mode automatically after 90s of remaining paused.
  useEffect(() => {
    if (!isOpen || isPlaying || isLoading || pendingAutoplayKey !== null) return

    const pausedAt = Date.now()
    let timerId: number | null = null

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
    }

    const scheduleCheck = () => {
      clearTimer()
      const elapsed = Date.now() - pausedAt
      if (elapsed >= PAUSED_AUTO_CLOSE_MS) {
        close()
        return
      }
      timerId = window.setTimeout(() => {
        timerId = null
        close()
      }, PAUSED_AUTO_CLOSE_MS - elapsed)
    }

    const handleResumeCheck = () => {
      if (document.visibilityState === 'hidden') return
      scheduleCheck()
    }

    scheduleCheck()
    document.addEventListener('visibilitychange', handleResumeCheck)
    window.addEventListener('focus', handleResumeCheck)

    return () => {
      clearTimer()
      document.removeEventListener('visibilitychange', handleResumeCheck)
      window.removeEventListener('focus', handleResumeCheck)
    }
  }, [
    isOpen,
    isPlaying,
    isLoading,
    pendingAutoplayKey,
    activeTrackIndex,
    activeUrl,
    pauseActivityTick,
    close,
  ])

  const playUrlRef = useRef(playUrl)
  const pauseRef = useRef(pause)
  const skipByRef = useRef(skipBy)
  const selectTrackRef = useRef(selectTrack)

  useEffect(() => {
    playUrlRef.current = playUrl
  }, [playUrl])

  useEffect(() => {
    pauseRef.current = pause
  }, [pause])

  useEffect(() => {
    skipByRef.current = skipBy
  }, [skipBy])

  useEffect(() => {
    selectTrackRef.current = selectTrack
  }, [selectTrack])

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

    setMediaSessionAction(ms, 'play', () => {
      if (activeUrl) playUrlRef.current(activeUrl)
    })
    setMediaSessionAction(ms, 'pause', () => {
      pauseRef.current()
    })
    setMediaSessionAction(ms, 'seekbackward', () => skipByRef.current(-15))
    setMediaSessionAction(ms, 'seekforward', () => skipByRef.current(15))
    setMediaSessionAction(
      ms,
      'previoustrack',
      activeTrackIndex > 0 ? () => selectTrackRef.current(activeTrackIndex - 1, true) : null,
    )
    setMediaSessionAction(
      ms,
      'nexttrack',
      activeTrackIndex < tracks.length - 1
        ? () => selectTrackRef.current(activeTrackIndex + 1, true)
        : null,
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
  }, [isOpen, activeTrack, activeReader, activeUrl, activeTrackIndex, tracks.length])

  // Keep MediaSession playbackState synced without tearing down metadata or handlers
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return
    }
    const ms = navigator.mediaSession
    ms.playbackState = isOpen && activeTrack ? (isPlaying ? 'playing' : 'paused') : 'none'
  }, [isOpen, activeTrack, isPlaying])

  const controlsValue = useMemo(
    () => ({
      isOpen,
      passageKey,
      tracks,
      activeTrackIndex,
      activeTrack,
      activeReaderLabel,
      isPlaying,
      isLoading,
      error,
      pendingAutoplayKey,
      ambientActive,
      enterAmbient,
      dismissAmbient,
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
      activeReaderLabel,
      isPlaying,
      isLoading,
      error,
      pendingAutoplayKey,
      ambientActive,
      enterAmbient,
      dismissAmbient,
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

  const progressValue = useMemo(() => ({ currentTime, duration }), [currentTime, duration])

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
            if (swappingStreamRef.current) {
              swappingStreamRef.current = false
            } else if (wasPausedOrStoppedRef.current) {
              wasPausedOrStoppedRef.current = false
              setAmbientDismissed(false)
            }
          }}
          onPause={() => {
            setIsLoading(false)
            setIsPlaying(false)
            if (!swappingStreamRef.current) {
              wasPausedOrStoppedRef.current = true
            }
          }}
          onEnded={() => {
            setIsLoading(false)
            const isBibleReaderMode = Boolean(passageKey?.startsWith('bible:'))

            if (activeTrackIndex < tracks.length - 1) {
              const nextInQueue = tracks[activeTrackIndex + 1]
              if (
                isBibleReaderMode &&
                ambientActiveRef.current &&
                activeTrack &&
                nextInQueue &&
                nextInQueue.bookId !== activeTrack.bookId
              ) {
                wasPausedOrStoppedRef.current = true
                setIsPlaying(false)
                return
              }
              selectTrack(activeTrackIndex + 1, true)
              return
            }

            if (ambientActiveRef.current && !ambientDismissedRef.current && activeTrack) {
              if (!isBibleReaderMode) {
                const separatorIdx = passageKey ? passageKey.indexOf(':') : -1
                if (separatorIdx !== -1 && passageKey) {
                  const endedDateKey = passageKey.slice(0, separatorIdx)
                  const endedPassageId = passageKey.slice(separatorIdx + 1)
                  const dailyReading = getDailyReading(parseDateKey(endedDateKey), {
                    showOt: readingSettings.showOt,
                    showWisdom: readingSettings.showWisdom,
                    showNt: readingSettings.showNt,
                    customReadingPlan: readingSettings.customReadingPlan,
                  })
                  const biblePassages = dailyReading.passages
                  const endedIndex = biblePassages.findIndex((p) => p.id === endedPassageId)
                  if (endedIndex !== -1) {
                    const requestId = ++playRequestIdRef.current
                    setIsLoading(true)
                    void (async () => {
                      try {
                        let nextUnread: (typeof biblePassages)[number] | null = null
                        if (isPublicMode) {
                          nextUnread = biblePassages[endedIndex + 1] ?? null
                        } else {
                          const completed = await markPassageCompleteAndReadIds(
                            user?.uid ?? null,
                            endedDateKey,
                            endedPassageId,
                          )
                          if (requestId !== playRequestIdRef.current) return
                          nextUnread =
                            biblePassages
                              .slice(endedIndex + 1)
                              .find((p) => !completed.includes(p.id)) ??
                            biblePassages.find(
                              (p) => p.id !== endedPassageId && !completed.includes(p.id),
                            ) ??
                            null
                        }
                        if (
                          !nextUnread ||
                          !ambientActiveRef.current ||
                          ambientDismissedRef.current
                        ) {
                          wasPausedOrStoppedRef.current = true
                          setIsLoading(false)
                          setIsPlaying(false)
                          return
                        }
                        const nextPassage = await queryClient.fetchQuery({
                          queryKey: bsbPassageQueryKey(endedDateKey, nextUnread.reference),
                          queryFn: () =>
                            fetchBsbPassage(nextUnread.reference, nextUnread.chapters ?? []),
                        })
                        if (requestId !== playRequestIdRef.current) return
                        const nextTracks = buildTracks(nextPassage)
                        const firstTrack = nextTracks[0]
                        const reader = firstTrack
                          ? resolveReaderForChapter(firstTrack.audioLinks, preferredReader)
                          : null
                        const url = reader && firstTrack ? firstTrack.audioLinks[reader] : null
                        if (!url || !ambientActiveRef.current || ambientDismissedRef.current) {
                          wasPausedOrStoppedRef.current = true
                          setIsLoading(false)
                          setIsPlaying(false)
                          return
                        }
                        const nextKey = `${endedDateKey}:${nextUnread.id}`
                        setAmbientDismissed(false)
                        setPassageKey(nextKey)
                        setTracks(nextTracks)
                        setActiveTrackIndex(0)
                        setCurrentTime(0)
                        setDuration(0)
                        setError(null)
                        playUrl(url, true)
                        if (
                          window.location.pathname === '/read' ||
                          window.location.pathname === '/read/'
                        ) {
                          void navigate({
                            to: '/read',
                            search: (prev) => ({
                              ...prev,
                              passage: nextUnread.id,
                            }),
                            replace: true,
                          })
                        }
                      } catch {
                        if (requestId !== playRequestIdRef.current) return
                        wasPausedOrStoppedRef.current = true
                        setIsLoading(false)
                        setIsPlaying(false)
                      }
                    })()
                    return
                  }
                }
                wasPausedOrStoppedRef.current = true
                setIsPlaying(false)
                setIsLoading(false)
                return
              }

              const book = getBibleBook(activeTrack.bookId)
              if (book && activeTrack.chapterNumber < book.chapters) {
                const requestId = ++playRequestIdRef.current
                const nextChapter = activeTrack.chapterNumber + 1
                const nextRef = `${book.name} ${nextChapter}`
                const nextKey = `bible:${book.bookId}:${nextChapter}`
                setIsLoading(true)
                void fetchBsbPassage(nextRef, [
                  { book: book.name, bookId: book.bookId, chapter: nextChapter },
                ])
                  .then((nextPassage) => {
                    if (requestId !== playRequestIdRef.current) return
                    const nextTracks = buildTracks(nextPassage)
                    const firstTrack = nextTracks[0]
                    const reader = firstTrack
                      ? resolveReaderForChapter(firstTrack.audioLinks, preferredReader)
                      : null
                    const url = reader && firstTrack ? firstTrack.audioLinks[reader] : null
                    if (!url || !ambientActiveRef.current || ambientDismissedRef.current) {
                      wasPausedOrStoppedRef.current = true
                      setIsLoading(false)
                      setIsPlaying(false)
                      return
                    }
                    setAmbientDismissed(false)
                    setPassageKey(nextKey)
                    setTracks(nextTracks)
                    setActiveTrackIndex(0)
                    setCurrentTime(0)
                    setDuration(0)
                    setError(null)
                    playUrl(url, true)
                    if (
                      window.location.pathname === '/bible' ||
                      window.location.pathname === '/bible/'
                    ) {
                      void navigate({
                        to: '/bible',
                        search: { book: book.bookId, chapter: nextChapter },
                        replace: true,
                      })
                    }
                  })
                  .catch(() => {
                    if (requestId !== playRequestIdRef.current) return
                    wasPausedOrStoppedRef.current = true
                    setIsLoading(false)
                    setIsPlaying(false)
                  })
                return
              }
            }

            wasPausedOrStoppedRef.current = true
            setIsPlaying(false)
          }}
          onError={() => {
            if (!audioRef.current?.getAttribute('src')) return
            swappingStreamRef.current = false
            wasPausedOrStoppedRef.current = true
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

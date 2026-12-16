import { createContext, useContext } from 'react'
import type { BsbPassageResult } from '@/features/bible/lib/bsbApi'

export const AUDIO_SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const

export interface AudioTrack {
  bookName: string
  bookId: string
  chapterNumber: number
  label: string
  audioLinks: Record<string, string>
}

export interface PassageAudioContextValue {
  isOpen: boolean
  passageKey: string | null
  tracks: AudioTrack[]
  activeTrackIndex: number
  activeTrack: AudioTrack | null
  activeReaderLabel: string | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
  pendingAutoplayKey: string | null
  ambientActive: boolean
  enterAmbient: () => void
  dismissAmbient: () => void
  registerAmbientAdvance: (handler: (endedPassageKey: string) => boolean) => () => void
  startPassage: (passage: BsbPassageResult, passageKey: string) => void
  requestAutoplayForPassage: (
    nextPassageKey: string,
    cachedPassage?: BsbPassageResult | null,
  ) => void
  consumePendingAutoplay: (passage: BsbPassageResult, passageKey: string) => void
  togglePlayPause: () => void
  pause: () => void
  close: () => void
  prevTrack: () => void
  nextTrack: () => void
  seek: (seconds: number) => void
  skipBy: (deltaSeconds: number) => void
  retry: () => void
}

export interface PassageAudioProgressContextValue {
  currentTime: number
  duration: number
}

export const PassageAudioContext = createContext<PassageAudioContextValue | undefined>(undefined)

export const PassageAudioProgressContext = createContext<
  PassageAudioProgressContextValue | undefined
>(undefined)

export function usePassageAudio() {
  const ctx = useContext(PassageAudioContext)
  if (!ctx) throw new Error('usePassageAudio must be used within a PassageAudioProvider')
  return ctx
}

export function usePassageAudioProgress() {
  const ctx = useContext(PassageAudioProgressContext)
  if (!ctx) {
    throw new Error('usePassageAudioProgress must be used within a PassageAudioProvider')
  }
  return ctx
}

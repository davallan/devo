import { createContext, useContext } from 'react'

export interface PassageAudioDockState {
  isOpen: boolean
  isPlaying: boolean
  isLoading: boolean
  onTogglePlayPause: () => void
}

export interface PassageAudioContextValue {
  dockAudio: PassageAudioDockState | null
  setDockAudio: (state: PassageAudioDockState | null) => void
}

export const PassageAudioContext = createContext<PassageAudioContextValue | undefined>(undefined)

export function usePassageAudioDock() {
  const ctx = useContext(PassageAudioContext)
  if (!ctx) throw new Error('usePassageAudioDock must be used within a PassageAudioProvider')
  return ctx
}

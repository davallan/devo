import type React from 'react'
import { useState } from 'react'
import {
  PassageAudioContext,
  type PassageAudioDockState,
} from '@/contexts/passage-audio-context'

export function PassageAudioProvider({ children }: { children: React.ReactNode }) {
  const [dockAudio, setDockAudio] = useState<PassageAudioDockState | null>(null)

  return (
    <PassageAudioContext.Provider value={{ dockAudio, setDockAudio }}>
      {children}
    </PassageAudioContext.Provider>
  )
}

import { createContext, useContext } from 'react'

export type TimerTab = 'read' | 'pray' | 'reflect'

export interface DailyTimers {
  read: number
  pray: number
  reflect: number
}

export interface TimersContextValue {
  timers: DailyTimers
  activeTimerTab: TimerTab | null
  isTimerActive: boolean
  goalSeconds: number
  resetTodayTimers: () => Promise<void>
}

export const TimersContext = createContext<TimersContextValue | undefined>(undefined)

export function useTimers() {
  const ctx = useContext(TimersContext)
  if (!ctx) throw new Error('useTimers must be used within a TimersProvider')
  return ctx
}

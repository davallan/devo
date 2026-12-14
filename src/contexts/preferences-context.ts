import { createContext, useContext } from 'react'
import type { ReadingPlan } from '@/features/bible/data/readingPlan'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ReadingFontSize = 'sm' | 'base' | 'lg'
export type ReadingLineSpacing = 'compact' | 'normal' | 'relaxed'
export type ReadingFontFamily =
  | 'serif'
  | 'modern-serif'
  | 'editorial-serif'
  | 'sans'
  | 'humanist-sans'
  | 'dyslexic'
  | 'mono'
export type ColorTheme = 'parchment' | 'sepia' | 'sage' | 'slate' | 'midnight'
export type PrayerViewMode = 'list' | 'stack'

export interface ReadingSettings {
  colorTheme: ColorTheme
  fontFamily: ReadingFontFamily
  fontSize: ReadingFontSize
  lineSpacing: ReadingLineSpacing
  redLetters: boolean
  showVerseNumbers: boolean
  prayerViewMode: PrayerViewMode
  showSpurgeonDevotional: boolean
  audioReader: string
  audioPlaybackRate: number
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  colorTheme: 'parchment',
  fontFamily: 'serif',
  fontSize: 'base',
  lineSpacing: 'normal',
  redLetters: false,
  showVerseNumbers: true,
  prayerViewMode: 'list',
  showSpurgeonDevotional: false,
  audioReader: '',
  audioPlaybackRate: 1,
}

export const DEFAULT_TIMER_GOAL_MINUTES = 15
export const TIMER_GOAL_OPTIONS = [15, 30, 45, 60] as const

export interface PreferencesContextValue {
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
  planId: ReadingPlan['id']
  setPlanId: (planId: ReadingPlan['id']) => Promise<void>
  readingSettings: ReadingSettings
  updateReadingSettings: (patch: Partial<ReadingSettings>) => Promise<void>
  timerGoalMinutes: number
  setTimerGoalMinutes: (minutes: number) => Promise<void>
  goalSeconds: number
  onboardingCompleted: boolean
  setOnboardingCompleted: (completed: boolean) => Promise<void>
  preferencesLoaded: boolean
}

export const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined)

export function usePreferences() {
  const ctx = useContext(PreferencesContext)
  if (!ctx) throw new Error('usePreferences must be used within a PreferencesProvider')
  return ctx
}

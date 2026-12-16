import { createContext, useContext } from 'react'
import type { BiblePosition } from '@/features/bible/data/bibleBooks'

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
export type BackgroundEffect = 'mesh' | 'smoke' | 'rays' | 'none'
export type BackgroundAnimationSpeed = 'off' | 'slow' | 'normal' | 'fast'
export type PrayerViewMode = 'list' | 'stack'
export type AppLogoVariant = 'classic' | 'alt'

export interface ReadingSettings {
  colorTheme: ColorTheme
  backgroundEffect: BackgroundEffect
  backgroundSpeed: BackgroundAnimationSpeed
  fontFamily: ReadingFontFamily
  fontSize: ReadingFontSize
  lineSpacing: ReadingLineSpacing
  redLetters: boolean
  showVerseNumbers: boolean
  prayerViewMode: PrayerViewMode
  showOt: boolean
  showWisdom: boolean
  showNt: boolean
  showSpurgeonDevotional: boolean
  audioReader: string
  audioPlaybackRate: number
  logoVariant: AppLogoVariant
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  colorTheme: 'parchment',
  backgroundEffect: 'mesh',
  backgroundSpeed: 'normal',
  fontFamily: 'serif',
  fontSize: 'base',
  lineSpacing: 'normal',
  redLetters: false,
  showVerseNumbers: true,
  prayerViewMode: 'list',
  showOt: true,
  showWisdom: true,
  showNt: true,
  showSpurgeonDevotional: false,
  audioReader: '',
  audioPlaybackRate: 1,
  logoVariant: 'classic',
}

export const COLOR_PALETTE_LABELS: Record<ColorTheme, string> = {
  parchment: 'Parchment',
  sepia: 'Sepia',
  sage: 'Sage',
  slate: 'Slate',
  midnight: 'Midnight',
}

export const FONT_FAMILY_LABELS: Record<ReadingFontFamily, string> = {
  serif: 'Classic Serif',
  'modern-serif': 'Modern Serif',
  'editorial-serif': 'Newsreader',
  sans: 'Clean Sans',
  'humanist-sans': 'Source Sans',
  dyslexic: 'Lexend (Dyslexic)',
  mono: 'Monospace',
}

export const DEFAULT_TIMER_GOAL_MINUTES = 15
export const TIMER_GOAL_OPTIONS = [15, 30, 45, 60] as const

export interface PreferencesContextValue {
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
  readingSettings: ReadingSettings
  updateReadingSettings: (patch: Partial<ReadingSettings>) => Promise<void>
  timerGoalMinutes: number
  setTimerGoalMinutes: (minutes: number) => Promise<void>
  goalSeconds: number
  onboardingCompleted: boolean
  setOnboardingCompleted: (completed: boolean) => Promise<void>
  biblePosition: BiblePosition
  setBiblePosition: (bookId: string, chapter: number) => void
  preferencesLoaded: boolean
}

export const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined)

export function usePreferences() {
  const ctx = useContext(PreferencesContext)
  if (!ctx) throw new Error('usePreferences must be used within a PreferencesProvider')
  return ctx
}

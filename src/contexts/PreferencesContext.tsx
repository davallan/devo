import React, { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import {
  DEFAULT_READING_SETTINGS,
  DEFAULT_TIMER_GOAL_MINUTES,
  PreferencesContext,
  TIMER_GOAL_OPTIONS,
  type ColorTheme,
  type PrayerViewMode,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ReadingSettings,
  type ThemeMode,
} from '@/contexts/preferences-context'
import type { ReadingPlan } from '@/features/bible/data/readingPlan'
import { rebuildDayReadingsCache } from '@/features/bible/hooks/useDayReadings'
import { setStoredEsvApiKey } from '@/features/bible/lib/esvApi'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { parseDateKey } from '@/lib/date'
import { db } from '@/lib/firebase'
import { userPreferencesDoc } from '@/lib/firestore'

const THEME_STORAGE_KEY = 'devo:theme'
const PLAN_STORAGE_KEY = 'devo:reading_plan'
const SETTINGS_STORAGE_KEY = 'devo:reading_settings'
const GOAL_MINUTES_STORAGE_KEY = 'devo:timer_goal_minutes'
const ONBOARDING_STORAGE_KEY = 'devo:onboarding_completed'

function isColorTheme(val: unknown): val is ColorTheme {
  return (
    val === 'parchment' ||
    val === 'sepia' ||
    val === 'sage' ||
    val === 'slate' ||
    val === 'midnight'
  )
}

function isReadingFontFamily(val: unknown): val is ReadingFontFamily {
  return val === 'serif' || val === 'modern-serif' || val === 'sans' || val === 'mono'
}

function isReadingFontSize(val: unknown): val is ReadingFontSize {
  return val === 'sm' || val === 'base' || val === 'lg'
}

function normalizeReadingFontSize(val: unknown, fallback: ReadingFontSize): ReadingFontSize {
  if (val === 'xl') return 'lg'
  return isReadingFontSize(val) ? val : fallback
}

function isReadingLineSpacing(val: unknown): val is ReadingLineSpacing {
  return val === 'compact' || val === 'normal' || val === 'relaxed'
}

function isPrayerViewMode(val: unknown): val is PrayerViewMode {
  return val === 'list' || val === 'stack'
}

function clampGoalMinutes(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val)
  if (!Number.isFinite(n)) return DEFAULT_TIMER_GOAL_MINUTES
  if (TIMER_GOAL_OPTIONS.includes(n as (typeof TIMER_GOAL_OPTIONS)[number])) return n
  return DEFAULT_TIMER_GOAL_MINUTES
}

function loadLocalTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'light'
}

function loadLocalPlanId(): ReadingPlan['id'] {
  if (typeof window === 'undefined') return 'bible-year'
  const saved = window.localStorage.getItem(PLAN_STORAGE_KEY)
  return saved === 'nt-psalms' ? 'nt-psalms' : 'bible-year'
}

function loadLocalGoalMinutes(): number {
  if (typeof window === 'undefined') return DEFAULT_TIMER_GOAL_MINUTES
  try {
    const raw = window.localStorage.getItem(GOAL_MINUTES_STORAGE_KEY)
    return raw ? clampGoalMinutes(Number(raw)) : DEFAULT_TIMER_GOAL_MINUTES
  } catch {
    return DEFAULT_TIMER_GOAL_MINUTES
  }
}

function loadLocalOnboardingCompleted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function saveLocalOnboardingCompleted(completed: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, String(completed))
  } catch {
    // Ignore storage quota errors
  }
}

function mergeReadingSettings(
  base: ReadingSettings,
  patch: Partial<ReadingSettings>,
): ReadingSettings {
  return {
    colorTheme: isColorTheme(patch.colorTheme) ? patch.colorTheme : base.colorTheme,
    fontFamily: isReadingFontFamily(patch.fontFamily) ? patch.fontFamily : base.fontFamily,
    fontSize: normalizeReadingFontSize(patch.fontSize, base.fontSize),
    lineSpacing: isReadingLineSpacing(patch.lineSpacing) ? patch.lineSpacing : base.lineSpacing,
    redLetters: typeof patch.redLetters === 'boolean' ? patch.redLetters : base.redLetters,
    showVerseNumbers:
      typeof patch.showVerseNumbers === 'boolean' ? patch.showVerseNumbers : base.showVerseNumbers,
    prayerViewMode: isPrayerViewMode(patch.prayerViewMode)
      ? patch.prayerViewMode
      : base.prayerViewMode,
    showSpurgeonDevotional:
      typeof patch.showSpurgeonDevotional === 'boolean'
        ? patch.showSpurgeonDevotional
        : base.showSpurgeonDevotional,
  }
}

function loadLocalReadingSettings(): ReadingSettings {
  if (typeof window === 'undefined') return DEFAULT_READING_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_READING_SETTINGS
    return mergeReadingSettings(DEFAULT_READING_SETTINGS, JSON.parse(raw) as Partial<ReadingSettings>)
  } catch {
    return DEFAULT_READING_SETTINGS
  }
}

function saveLocalReadingSettings(settings: ReadingSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}

const THEME_BACKGROUND_HEX: Record<ColorTheme, { light: string; dark: string }> = {
  parchment: { light: '#FAF8F5', dark: '#121110' },
  sepia: { light: '#F4ECD8', dark: '#1A1612' },
  sage: { light: '#F4F7F4', dark: '#101512' },
  slate: { light: '#F5F7FA', dark: '#0F141C' },
  midnight: { light: '#000000', dark: '#000000' },
}

function syncThemeColorMeta(colorTheme: ColorTheme, isDark: boolean): void {
  if (typeof document === 'undefined') return
  const hex = THEME_BACKGROUND_HEX[colorTheme][isDark ? 'dark' : 'light']
  document.documentElement.style.backgroundColor = hex
  if (document.body) {
    document.body.style.backgroundColor = hex
  }
  const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'))
  if (metas.length === 0) {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = hex
    document.head.appendChild(meta)
    return
  }
  const [primary, ...rest] = metas
  primary.removeAttribute('media')
  primary.setAttribute('content', hex)
  for (const extra of rest) {
    extra.remove()
  }
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, isFirebaseConfigured } = useAuth()
  const queryClient = useQueryClient()
  const todayKey = useTodayDateKey()

  const [theme, setThemeState] = useState<ThemeMode>(loadLocalTheme)
  const [planId, setPlanIdState] = useState<ReadingPlan['id']>(loadLocalPlanId)
  const [readingSettings, setReadingSettingsState] = useState<ReadingSettings>(loadLocalReadingSettings)
  const [timerGoalMinutes, setTimerGoalMinutesState] = useState<number>(loadLocalGoalMinutes)
  const [onboardingCompleted, setOnboardingCompletedState] = useState<boolean>(
    loadLocalOnboardingCompleted,
  )
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const preferencesLoaded = !db || !user || loadedUid === user.uid

  // Apply light/dark/system theme class and color palette
  useEffect(() => {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    if (readingSettings.colorTheme === 'parchment') {
      delete root.dataset.colorTheme
    } else {
      root.dataset.colorTheme = readingSettings.colorTheme
    }

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches)
      const effectiveDark = isDark || readingSettings.colorTheme === 'midnight'
      root.classList.toggle('dark', isDark)
      root.style.colorScheme = effectiveDark ? 'dark' : 'light'
      syncThemeColorMeta(readingSettings.colorTheme, effectiveDark)
    }

    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme, readingSettings.colorTheme])

  // Apply reading font dataset attribute
  useEffect(() => {
    document.documentElement.dataset.readingFont = readingSettings.fontFamily
  }, [readingSettings.fontFamily])

  // Single unified Firestore listener on users/{uid}/settings/preferences
  useEffect(() => {
    if (!db || !user) return
    const prefRef = userPreferencesDoc(db, user.uid)

    const unsub = onSnapshot(
      prefRef,
      (snap) => {
        if (!snap.exists()) {
          setThemeState('light')
          setPlanIdState('bible-year')
          setTimerGoalMinutesState(DEFAULT_TIMER_GOAL_MINUTES)
          setReadingSettingsState(DEFAULT_READING_SETTINGS)
          saveLocalReadingSettings(DEFAULT_READING_SETTINGS)
          setOnboardingCompletedState(false)
          saveLocalOnboardingCompleted(false)
          setStoredEsvApiKey('')
          setLoadedUid(user.uid)
          void setDoc(
            prefRef,
            {
              theme: 'light',
              planId: 'bible-year',
              timerGoalMinutes: DEFAULT_TIMER_GOAL_MINUTES,
              readingSettings: DEFAULT_READING_SETTINGS,
              onboardingCompleted: false,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch((err) => {
            console.error('Failed to seed user preferences:', err)
          })
          return
        }

        const data = snap.data()

        const remoteOnboardingCompleted = data.onboardingCompleted === true
        setOnboardingCompletedState(remoteOnboardingCompleted)
        saveLocalOnboardingCompleted(remoteOnboardingCompleted)
        setLoadedUid(user.uid)

        if (data.theme === 'light' || data.theme === 'dark' || data.theme === 'system') {
          setThemeState(data.theme)
          window.localStorage.setItem(THEME_STORAGE_KEY, data.theme)
        }

        if (data.planId === 'bible-year' || data.planId === 'nt-psalms') {
          setPlanIdState(data.planId)
          window.localStorage.setItem(PLAN_STORAGE_KEY, data.planId)
        }

        if (typeof data.timerGoalMinutes === 'number') {
          const clamped = clampGoalMinutes(data.timerGoalMinutes)
          setTimerGoalMinutesState(clamped)
          try {
            window.localStorage.setItem(GOAL_MINUTES_STORAGE_KEY, String(clamped))
          } catch {
            // Ignore storage quota errors
          }
        }

        const remoteReading = data.readingSettings as Partial<ReadingSettings> | undefined
        if (!remoteReading) {
          setReadingSettingsState(DEFAULT_READING_SETTINGS)
          saveLocalReadingSettings(DEFAULT_READING_SETTINGS)
          void setDoc(
            prefRef,
            {
              readingSettings: DEFAULT_READING_SETTINGS,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch((err) => {
            console.error('Failed to seed reading settings:', err)
          })
        } else {
          setReadingSettingsState(() => {
            const merged = mergeReadingSettings(DEFAULT_READING_SETTINGS, remoteReading)
            saveLocalReadingSettings(merged)
            return merged
          })
        }

        if (typeof data.esvApiKey === 'string' && data.esvApiKey.trim()) {
          setStoredEsvApiKey(data.esvApiKey)
          void queryClient.invalidateQueries({ queryKey: ['esv-passage'] })
        } else {
          setStoredEsvApiKey('')
        }
      },
      (err) => {
        console.error('Failed to sync user preferences:', err)
        setLoadedUid(user.uid)
      },
    )

    return unsub
  }, [user, queryClient])

  // Prefetch today's reading passages once auth is ready
  useEffect(() => {
    if (authLoading || (isFirebaseConfigured && !user)) return
    rebuildDayReadingsCache(queryClient, parseDateKey(todayKey), planId)
  }, [authLoading, isFirebaseConfigured, user, queryClient, todayKey, planId])

  const setTheme = (nextTheme: ThemeMode) => {
    setThemeState(nextTheme)
    if (db && user) {
      void setDoc(
        userPreferencesDoc(db, user.uid),
        { theme: nextTheme, updatedAt: serverTimestamp() },
        { merge: true },
      ).catch((err) => {
        console.error('Failed to persist theme:', err)
      })
    }
  }

  const setPlanId = async (nextPlan: ReadingPlan['id']) => {
    setPlanIdState(nextPlan)
    window.localStorage.setItem(PLAN_STORAGE_KEY, nextPlan)

    if (db && user) {
      await setDoc(
        userPreferencesDoc(db, user.uid),
        { planId: nextPlan, updatedAt: serverTimestamp() },
        { merge: true },
      )
    }
  }

  const updateReadingSettings = async (patch: Partial<ReadingSettings>) => {
    const next: ReadingSettings = { ...readingSettings, ...patch }
    setReadingSettingsState(next)
    saveLocalReadingSettings(next)

    if (db && user) {
      try {
        await setDoc(
          userPreferencesDoc(db, user.uid),
          { readingSettings: next, updatedAt: serverTimestamp() },
          { merge: true },
        )
      } catch (err) {
        console.error('Failed to persist reading settings:', err)
      }
    }
  }

  const setTimerGoalMinutes = async (minutes: number) => {
    const clamped = clampGoalMinutes(minutes)
    setTimerGoalMinutesState(clamped)
    try {
      window.localStorage.setItem(GOAL_MINUTES_STORAGE_KEY, String(clamped))
    } catch {
      // Ignore storage quota errors
    }
    if (db && user) {
      await setDoc(
        userPreferencesDoc(db, user.uid),
        { timerGoalMinutes: clamped, updatedAt: serverTimestamp() },
        { merge: true },
      )
    }
  }

  const setOnboardingCompleted = async (completed: boolean) => {
    setOnboardingCompletedState(completed)
    saveLocalOnboardingCompleted(completed)
    if (db && user) {
      try {
        await setDoc(
          userPreferencesDoc(db, user.uid),
          { onboardingCompleted: completed, updatedAt: serverTimestamp() },
          { merge: true },
        )
      } catch (err) {
        console.error('Failed to persist onboarding status:', err)
      }
    }
  }

  return (
    <PreferencesContext.Provider
      value={{
        theme,
        setTheme,
        planId,
        setPlanId,
        readingSettings,
        updateReadingSettings,
        timerGoalMinutes,
        setTimerGoalMinutes,
        goalSeconds: Math.round((timerGoalMinutes * 60) / 3),
        onboardingCompleted,
        setOnboardingCompleted,
        preferencesLoaded,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  )
}

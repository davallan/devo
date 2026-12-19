import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { AUDIO_SPEED_OPTIONS } from '@/contexts/passage-audio-context'
import {
  DEFAULT_READING_SETTINGS,
  DEFAULT_TIMER_GOAL_MINUTES,
  PreferencesContext,
  resolveEffectiveColorTheme,
  TIMER_GOAL_OPTIONS,
  type BackgroundAnimationSpeed,
  type BackgroundEffect,
  type ColorTheme,
  type ConcreteColorTheme,
  type PrayerViewMode,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ReadingSettings,
  type ThemeMode,
} from '@/contexts/preferences-context'
import {
  type BiblePosition,
  loadLastBiblePosition,
  normalizeBiblePosition,
  saveLastBiblePosition,
} from '@/features/bible/data/bibleBooks'
import {
  buildDailyTracksConfig,
  normalizeCustomReadingPlan,
  type ReadingPlanMode,
} from '@/features/bible/data/readingPlan'
import { rebuildDayReadingsCache } from '@/features/bible/hooks/useDayReadings'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { parseDateKey } from '@/lib/date'
import { db } from '@/lib/firebase'
import { userPreferencesDoc } from '@/lib/firestore'
import { setHapticsEnabled } from '@/lib/haptics'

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
    val === 'midnight' ||
    val === 'random'
  )
}

function isBackgroundEffect(val: unknown): val is BackgroundEffect {
  return val === 'mesh' || val === 'smoke' || val === 'rays' || val === 'random' || val === 'none'
}

function isBackgroundSpeed(val: unknown): val is BackgroundAnimationSpeed {
  return val === 'off' || val === 'slow' || val === 'normal' || val === 'fast'
}

function isReadingFontFamily(val: unknown): val is ReadingFontFamily {
  return (
    val === 'serif' ||
    val === 'modern-serif' ||
    val === 'editorial-serif' ||
    val === 'sans' ||
    val === 'humanist-sans' ||
    val === 'dyslexic' ||
    val === 'mono'
  )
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

function normalizeAudioPlaybackRate(val: unknown, fallback: number): number {
  if (typeof val === 'number' && (AUDIO_SPEED_OPTIONS as readonly number[]).includes(val)) {
    return val
  }
  return fallback
}

function clampGoalMinutes(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val)
  if (!Number.isFinite(n)) return DEFAULT_TIMER_GOAL_MINUTES
  if (TIMER_GOAL_OPTIONS.includes(n as (typeof TIMER_GOAL_OPTIONS)[number])) return n
  return DEFAULT_TIMER_GOAL_MINUTES
}

function loadLocalTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system'
  } catch {
    return 'system'
  }
}

function saveLocalTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage quota errors
  }
}

function consumeLegacyNtPsalmsFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.localStorage.getItem(PLAN_STORAGE_KEY)
    if (raw !== null) {
      window.localStorage.removeItem(PLAN_STORAGE_KEY)
    }
    return raw === 'nt-psalms'
  } catch {
    return false
  }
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

function saveLocalGoalMinutes(minutes: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(GOAL_MINUTES_STORAGE_KEY, String(minutes))
  } catch {
    // Ignore storage quota errors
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
  patch: Partial<ReadingSettings> & { backgroundAnimated?: unknown },
  legacyPlanId?: unknown,
): ReadingSettings {
  const hasExplicitTracks =
    typeof patch.showOt === 'boolean' ||
    typeof patch.showWisdom === 'boolean' ||
    typeof patch.showNt === 'boolean'
  const fallbackShowOt = !hasExplicitTracks && legacyPlanId === 'nt-psalms' ? false : base.showOt

  const resolvedSpeed: BackgroundAnimationSpeed = isBackgroundSpeed(patch.backgroundSpeed)
    ? patch.backgroundSpeed
    : patch.backgroundAnimated === false
      ? 'off'
      : base.backgroundSpeed

  const resolvedCustomPlan =
    'customReadingPlan' in patch
      ? normalizeCustomReadingPlan(patch.customReadingPlan)
      : normalizeCustomReadingPlan(base.customReadingPlan)
  const requestedPlanMode: ReadingPlanMode =
    patch.readingPlanMode === 'custom' || patch.readingPlanMode === 'default'
      ? patch.readingPlanMode
      : base.readingPlanMode
  const resolvedPlanMode: ReadingPlanMode =
    requestedPlanMode === 'custom' && resolvedCustomPlan !== null ? 'custom' : 'default'

  const merged: ReadingSettings = {
    colorTheme: isColorTheme(patch.colorTheme) ? patch.colorTheme : base.colorTheme,
    backgroundEffect: isBackgroundEffect(patch.backgroundEffect)
      ? patch.backgroundEffect
      : base.backgroundEffect,
    backgroundSpeed: resolvedSpeed,
    fontFamily: isReadingFontFamily(patch.fontFamily) ? patch.fontFamily : base.fontFamily,
    fontSize: normalizeReadingFontSize(patch.fontSize, base.fontSize),
    lineSpacing: isReadingLineSpacing(patch.lineSpacing) ? patch.lineSpacing : base.lineSpacing,
    redLetters: typeof patch.redLetters === 'boolean' ? patch.redLetters : base.redLetters,
    showVerseNumbers:
      typeof patch.showVerseNumbers === 'boolean' ? patch.showVerseNumbers : base.showVerseNumbers,
    showFootnotes:
      typeof patch.showFootnotes === 'boolean' ? patch.showFootnotes : base.showFootnotes,
    prayerViewMode: isPrayerViewMode(patch.prayerViewMode)
      ? patch.prayerViewMode
      : base.prayerViewMode,
    showOt: typeof patch.showOt === 'boolean' ? patch.showOt : fallbackShowOt,
    showWisdom: typeof patch.showWisdom === 'boolean' ? patch.showWisdom : base.showWisdom,
    showNt: typeof patch.showNt === 'boolean' ? patch.showNt : base.showNt,
    readingPlanMode: resolvedPlanMode,
    customReadingPlan: resolvedCustomPlan,
    showSpurgeonDevotional:
      typeof patch.showSpurgeonDevotional === 'boolean'
        ? patch.showSpurgeonDevotional
        : base.showSpurgeonDevotional,
    audioReader: typeof patch.audioReader === 'string' ? patch.audioReader : base.audioReader,
    audioPlaybackRate: normalizeAudioPlaybackRate(patch.audioPlaybackRate, base.audioPlaybackRate),
    hapticsEnabled:
      typeof patch.hapticsEnabled === 'boolean' ? patch.hapticsEnabled : base.hapticsEnabled,
  }

  // Guarantee at least one daily track remains enabled in default 1-year mode
  if (
    merged.readingPlanMode === 'default' &&
    !merged.showOt &&
    !merged.showWisdom &&
    !merged.showNt &&
    !merged.showSpurgeonDevotional
  ) {
    merged.showNt = true
  }

  return merged
}

function loadLocalReadingSettings(): ReadingSettings {
  if (typeof window === 'undefined') return DEFAULT_READING_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    const legacyPlan = consumeLegacyNtPsalmsFlag() ? 'nt-psalms' : undefined
    if (!raw) {
      const initial = legacyPlan
        ? mergeReadingSettings(DEFAULT_READING_SETTINGS, {}, legacyPlan)
        : DEFAULT_READING_SETTINGS
      if (legacyPlan) saveLocalReadingSettings(initial)
      return initial
    }
    return mergeReadingSettings(
      DEFAULT_READING_SETTINGS,
      JSON.parse(raw) as Partial<ReadingSettings>,
      legacyPlan,
    )
  } catch {
    return DEFAULT_READING_SETTINGS
  }
}

function saveLocalReadingSettings(settings: ReadingSettings): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}

const THEME_BACKGROUND_HEX: Record<ConcreteColorTheme, { light: string; dark: string }> = {
  parchment: { light: '#FAF8F5', dark: '#121110' },
  sepia: { light: '#F4ECD8', dark: '#1A1612' },
  sage: { light: '#F4F7F4', dark: '#101512' },
  slate: { light: '#F5F7FA', dark: '#0F141C' },
  midnight: { light: '#000000', dark: '#000000' },
}

function syncRootBackground(colorTheme: ConcreteColorTheme, isDark: boolean): void {
  if (typeof document === 'undefined') return
  const hex = THEME_BACKGROUND_HEX[colorTheme][isDark ? 'dark' : 'light']
  document.documentElement.style.backgroundColor = hex
  if (document.body) {
    document.body.style.backgroundColor = hex
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]')
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', hex)
  }
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, isFirebaseConfigured } = useAuth()
  const queryClient = useQueryClient()
  const todayKey = useTodayDateKey()

  const [theme, setThemeState] = useState<ThemeMode>(loadLocalTheme)
  const [readingSettings, setReadingSettingsState] = useState<ReadingSettings>(loadLocalReadingSettings)
  const [timerGoalMinutes, setTimerGoalMinutesState] = useState<number>(loadLocalGoalMinutes)
  const [onboardingCompleted, setOnboardingCompletedState] = useState<boolean>(
    loadLocalOnboardingCompleted,
  )
  const [biblePosition, setBiblePositionState] = useState<BiblePosition>(loadLastBiblePosition)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const preferencesLoaded = !db || !user || loadedUid === user.uid

  const readingSettingsRef = useRef(readingSettings)
  useEffect(() => {
    readingSettingsRef.current = readingSettings
  }, [readingSettings])

  // Reset in-memory state on sign-out so the next user never inherits prior-account values
  useEffect(() => {
    const handleSignedOut = () => {
      setThemeState('system')
      setReadingSettingsState(DEFAULT_READING_SETTINGS)
      setTimerGoalMinutesState(DEFAULT_TIMER_GOAL_MINUTES)
      setOnboardingCompletedState(false)
      setBiblePositionState(normalizeBiblePosition(null))
      setLoadedUid(null)
    }
    window.addEventListener('devo:signed-out', handleSignedOut)
    return () => window.removeEventListener('devo:signed-out', handleSignedOut)
  }, [])

  // Apply light/dark/system theme class and color palette
  useEffect(() => {
    saveLocalTheme(theme)
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches)
      const resolvedTheme = resolveEffectiveColorTheme(readingSettings.colorTheme, isDark)
      if (resolvedTheme === 'parchment') {
        delete root.dataset.colorTheme
      } else {
        root.dataset.colorTheme = resolvedTheme
      }
      const effectiveDark = isDark || resolvedTheme === 'midnight'
      root.classList.toggle('dark', isDark)
      root.style.colorScheme = effectiveDark ? 'dark' : 'light'
      syncRootBackground(resolvedTheme, effectiveDark)
    }

    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme, readingSettings.colorTheme])

  // Apply reading font dataset attribute
  useEffect(() => {
    document.documentElement.dataset.readingFont = readingSettings.fontFamily
  }, [readingSettings.fontFamily])

  // Keep global haptics preference synchronized with user settings
  useEffect(() => {
    setHapticsEnabled(readingSettings.hapticsEnabled)
  }, [readingSettings.hapticsEnabled])

  // Single unified Firestore listener on users/{uid}/settings/preferences
  useEffect(() => {
    if (!db || !user) return
    const prefRef = userPreferencesDoc(db, user.uid)

    const unsub = onSnapshot(
      prefRef,
      (snap) => {
        if (!snap.exists()) {
          // Avoid overwriting remote cloud preferences on a transient offline cache miss
          if (snap.metadata.fromCache) {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setLoadedUid(user.uid)
            }
            return
          }

          setThemeState('system')
          saveLocalTheme('system')
          setTimerGoalMinutesState(DEFAULT_TIMER_GOAL_MINUTES)
          saveLocalGoalMinutes(DEFAULT_TIMER_GOAL_MINUTES)
          setReadingSettingsState(DEFAULT_READING_SETTINGS)
          saveLocalReadingSettings(DEFAULT_READING_SETTINGS)
          setOnboardingCompletedState(false)
          saveLocalOnboardingCompleted(false)
          const defaultBiblePos = normalizeBiblePosition(null)
          setBiblePositionState(defaultBiblePos)
          saveLastBiblePosition(defaultBiblePos.bookId, defaultBiblePos.chapter)
          setLoadedUid(user.uid)
          void setDoc(
            prefRef,
            {
              theme: 'system',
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

        const nextBiblePos = normalizeBiblePosition(data.biblePosition)
        setBiblePositionState(nextBiblePos)
        saveLastBiblePosition(nextBiblePos.bookId, nextBiblePos.chapter)

        const nextTheme: ThemeMode =
          data.theme === 'light' || data.theme === 'dark' || data.theme === 'system'
            ? data.theme
            : 'system'
        setThemeState(nextTheme)
        saveLocalTheme(nextTheme)

        const nextGoal =
          typeof data.timerGoalMinutes === 'number'
            ? clampGoalMinutes(data.timerGoalMinutes)
            : DEFAULT_TIMER_GOAL_MINUTES
        setTimerGoalMinutesState(nextGoal)
        saveLocalGoalMinutes(nextGoal)

        const remoteReading = data.readingSettings as Partial<ReadingSettings> | undefined
        if (!remoteReading) {
          const seeded = mergeReadingSettings(DEFAULT_READING_SETTINGS, {}, data.planId)
          setReadingSettingsState(seeded)
          saveLocalReadingSettings(seeded)
          void setDoc(
            prefRef,
            {
              readingSettings: seeded,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch((err) => {
            console.error('Failed to seed reading settings:', err)
          })
        } else {
          const merged = mergeReadingSettings(DEFAULT_READING_SETTINGS, remoteReading, data.planId)
          saveLocalReadingSettings(merged)
          setReadingSettingsState(merged)
        }

        setLoadedUid(user.uid)
      },
      (err) => {
        console.error('Failed to sync user preferences:', err)
        setLoadedUid(user.uid)
      },
    )

    return unsub
  }, [user])

  // Prefetch today's reading passages once auth and preferences are ready
  useEffect(() => {
    if (authLoading || !preferencesLoaded || (isFirebaseConfigured && !user)) return
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/read')) {
      const urlDate = new URLSearchParams(window.location.search).get('date')
      if (urlDate && urlDate !== todayKey) return
    }
    rebuildDayReadingsCache(
      queryClient,
      parseDateKey(todayKey),
      buildDailyTracksConfig({
        showOt: readingSettings.showOt,
        showWisdom: readingSettings.showWisdom,
        showNt: readingSettings.showNt,
        readingPlanMode: readingSettings.readingPlanMode,
        customReadingPlan: readingSettings.customReadingPlan,
      }),
    )
  }, [
    authLoading,
    preferencesLoaded,
    isFirebaseConfigured,
    user,
    queryClient,
    todayKey,
    readingSettings.showOt,
    readingSettings.showWisdom,
    readingSettings.showNt,
    readingSettings.readingPlanMode,
    readingSettings.customReadingPlan,
  ])

  const setTheme = useCallback(
    (nextTheme: ThemeMode) => {
      setThemeState(nextTheme)
      saveLocalTheme(nextTheme)
      if (db && user) {
        void setDoc(
          userPreferencesDoc(db, user.uid),
          { theme: nextTheme, updatedAt: serverTimestamp() },
          { merge: true },
        ).catch((err) => {
          console.error('Failed to persist theme:', err)
        })
      }
    },
    [user],
  )

  const updateReadingSettings = useCallback(
    async (patch: Partial<ReadingSettings>) => {
      const next = mergeReadingSettings(readingSettingsRef.current, patch)
      readingSettingsRef.current = next
      setHapticsEnabled(next.hapticsEnabled)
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
    },
    [user],
  )

  const setTimerGoalMinutes = useCallback(
    async (minutes: number) => {
      const clamped = clampGoalMinutes(minutes)
      setTimerGoalMinutesState(clamped)
      saveLocalGoalMinutes(clamped)
      if (db && user) {
        try {
          await setDoc(
            userPreferencesDoc(db, user.uid),
            { timerGoalMinutes: clamped, updatedAt: serverTimestamp() },
            { merge: true },
          )
        } catch (err) {
          console.error('Failed to persist daily goal:', err)
        }
      }
    },
    [user],
  )

  const setOnboardingCompleted = useCallback(
    async (completed: boolean) => {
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
    },
    [user],
  )

  const setBiblePosition = useCallback(
    (bookId: string, chapter: number) => {
      const normalized = normalizeBiblePosition({ bookId, chapter })
      setBiblePositionState((prev) =>
        prev.bookId === normalized.bookId && prev.chapter === normalized.chapter
          ? prev
          : normalized,
      )
      saveLastBiblePosition(normalized.bookId, normalized.chapter)
      if (db && user) {
        void setDoc(
          userPreferencesDoc(db, user.uid),
          { biblePosition: normalized, updatedAt: serverTimestamp() },
          { merge: true },
        ).catch((err) => {
          console.error('Failed to persist Bible position:', err)
        })
      }
    },
    [user],
  )

  const goalSeconds = Math.round((timerGoalMinutes * 60) / 3)

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      readingSettings,
      updateReadingSettings,
      timerGoalMinutes,
      setTimerGoalMinutes,
      goalSeconds,
      onboardingCompleted,
      setOnboardingCompleted,
      biblePosition,
      setBiblePosition,
      preferencesLoaded,
    }),
    [
      theme,
      setTheme,
      readingSettings,
      updateReadingSettings,
      timerGoalMinutes,
      setTimerGoalMinutes,
      goalSeconds,
      onboardingCompleted,
      setOnboardingCompleted,
      biblePosition,
      setBiblePosition,
      preferencesLoaded,
    ],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

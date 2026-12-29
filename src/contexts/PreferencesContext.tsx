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
  type BackgroundAnimationSpeed,
  type BackgroundEffect,
  type ColorTheme,
  type ConcreteColorTheme,
  type CustomReadingPlan,
  type PrayerViewMode,
  type ReadingFontFamily,
  type ReadingFontSize,
  type ReadingLineSpacing,
  type ReadingSettings,
  type ThemeMode,
} from '@/contexts/preferences-context'
import {
  type BiblePosition,
  getBibleBook,
  loadLastBiblePosition,
  normalizeBiblePosition,
  saveLastBiblePosition,
} from '@/features/bible/data/bibleBooks'
import { rebuildDayReadingsCache } from '@/features/bible/hooks/useDayReadings'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { isValidDateKey, parseDateKey } from '@/lib/date'
import {
  clampGoalMinutes,
  extractAccountReadingPlan,
  getOrCreateDeviceId,
  resolveAccountReadingPlan,
  resolveAccountTimerGoalMinutes,
  resolveDevicePreferencesFromDoc,
  type DeviceSettingsSnapshot,
} from '@/lib/deviceSettings'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite, userPreferencesDoc } from '@/lib/firestore'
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
  return (
    val === 'mesh' ||
    val === 'smoke' ||
    val === 'rays' ||
    val === 'grain' ||
    val === 'warp' ||
    val === 'neuro' ||
    val === 'random' ||
    val === 'none'
  )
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

function normalizeCustomReadingPlan(
  val: unknown,
  fallback: CustomReadingPlan | null,
): CustomReadingPlan | null {
  if (val === null) return null
  if (val === undefined) return fallback
  if (typeof val !== 'object') return fallback
  const candidate = val as Partial<CustomReadingPlan>
  const book = getBibleBook(typeof candidate.bookId === 'string' ? candidate.bookId : undefined)
  if (!book || !isValidDateKey(candidate.startDateKey)) return fallback
  return {
    bookId: book.bookId,
    startDateKey: candidate.startDateKey,
  }
}

function normalizeAudioPlaybackRate(val: unknown, fallback: number): number {
  if (typeof val === 'number' && (AUDIO_SPEED_OPTIONS as readonly number[]).includes(val)) {
    return val
  }
  return fallback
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
    showSpurgeonDevotional:
      typeof patch.showSpurgeonDevotional === 'boolean'
        ? patch.showSpurgeonDevotional
        : base.showSpurgeonDevotional,
    customReadingPlan:
      'customReadingPlan' in patch
        ? normalizeCustomReadingPlan(patch.customReadingPlan, base.customReadingPlan)
        : base.customReadingPlan,
    audioReader: typeof patch.audioReader === 'string' ? patch.audioReader : base.audioReader,
    audioPlaybackRate: normalizeAudioPlaybackRate(patch.audioPlaybackRate, base.audioPlaybackRate),
    hapticsEnabled:
      typeof patch.hapticsEnabled === 'boolean' ? patch.hapticsEnabled : base.hapticsEnabled,
    commandPaletteEnabled:
      typeof patch.commandPaletteEnabled === 'boolean'
        ? patch.commandPaletteEnabled
        : base.commandPaletteEnabled,
  }

  // Guarantee at least one daily track remains enabled
  if (
    !merged.showOt &&
    !merged.showWisdom &&
    !merged.showNt &&
    !merged.showSpurgeonDevotional &&
    !merged.customReadingPlan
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
  const { user, loading: authLoading, isPublicMode } = useAuth()
  const queryClient = useQueryClient()
  const todayKey = useTodayDateKey()

  const [deviceId] = useState<string>(getOrCreateDeviceId)
  const [theme, setThemeState] = useState<ThemeMode>(loadLocalTheme)
  const [readingSettings, setReadingSettingsState] = useState<ReadingSettings>(loadLocalReadingSettings)
  const [timerGoalMinutes, setTimerGoalMinutesState] = useState<number>(loadLocalGoalMinutes)
  const [onboardingCompleted, setOnboardingCompletedState] = useState<boolean>(
    loadLocalOnboardingCompleted,
  )
  const [biblePosition, setBiblePositionState] = useState<BiblePosition>(loadLastBiblePosition)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [deviceCount, setDeviceCount] = useState<number>(1)
  const preferencesLoaded = !db || !user || loadedUid === user.uid

  const isGuestSession = !authLoading && isPublicMode
  const effectiveTheme: ThemeMode = isGuestSession ? 'system' : theme
  const effectiveReadingSettings: ReadingSettings = isGuestSession
    ? DEFAULT_READING_SETTINGS
    : readingSettings
  const effectiveTimerGoalMinutes = isGuestSession ? DEFAULT_TIMER_GOAL_MINUTES : timerGoalMinutes
  const effectiveOnboardingCompleted = isGuestSession ? true : onboardingCompleted

  const themeRef = useRef(effectiveTheme)
  const readingSettingsRef = useRef(effectiveReadingSettings)
  const registeredDeviceIdsRef = useRef<string[]>([deviceId])
  const registeredDeviceForUidRef = useRef<string | null>(null)

  useEffect(() => {
    themeRef.current = effectiveTheme
  }, [effectiveTheme])

  useEffect(() => {
    readingSettingsRef.current = effectiveReadingSettings
  }, [effectiveReadingSettings])

  // Reset in-memory state on sign-out so the next user never inherits prior-account values
  useEffect(() => {
    const handleSignedOut = () => {
      setThemeState('system')
      setReadingSettingsState(DEFAULT_READING_SETTINGS)
      setTimerGoalMinutesState(DEFAULT_TIMER_GOAL_MINUTES)
      setOnboardingCompletedState(false)
      setBiblePositionState(normalizeBiblePosition(null))
      setLoadedUid(null)
      setDeviceCount(1)
      registeredDeviceIdsRef.current = [deviceId]
      registeredDeviceForUidRef.current = null
    }
    window.addEventListener('devo:signed-out', handleSignedOut)
    return () => window.removeEventListener('devo:signed-out', handleSignedOut)
  }, [deviceId])

  // Apply light/dark/system theme class and color palette
  useEffect(() => {
    if (!isPublicMode) {
      saveLocalTheme(effectiveTheme)
    }
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const isDark = effectiveTheme === 'dark' || (effectiveTheme === 'system' && media.matches)
      const resolvedTheme = resolveEffectiveColorTheme(effectiveReadingSettings.colorTheme, isDark)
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
  }, [effectiveTheme, effectiveReadingSettings.colorTheme, isPublicMode])

  // Apply reading font and size dataset attributes
  useEffect(() => {
    document.documentElement.dataset.readingFont = effectiveReadingSettings.fontFamily
    document.documentElement.dataset.readingSize = effectiveReadingSettings.fontSize
  }, [effectiveReadingSettings.fontFamily, effectiveReadingSettings.fontSize])

  // Keep global haptics preference synchronized with user settings
  useEffect(() => {
    setHapticsEnabled(effectiveReadingSettings.hapticsEnabled)
  }, [effectiveReadingSettings.hapticsEnabled])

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

          const initialSnapshot: DeviceSettingsSnapshot = {
            theme: 'system',
            readingSettings: DEFAULT_READING_SETTINGS,
            updatedAt: Date.now(),
          }
          themeRef.current = initialSnapshot.theme
          readingSettingsRef.current = initialSnapshot.readingSettings
          setThemeState(initialSnapshot.theme)
          saveLocalTheme(initialSnapshot.theme)
          setTimerGoalMinutesState(DEFAULT_TIMER_GOAL_MINUTES)
          saveLocalGoalMinutes(DEFAULT_TIMER_GOAL_MINUTES)
          setReadingSettingsState(initialSnapshot.readingSettings)
          saveLocalReadingSettings(initialSnapshot.readingSettings)
          setOnboardingCompletedState(false)
          saveLocalOnboardingCompleted(false)
          const defaultBiblePos = normalizeBiblePosition(null)
          setBiblePositionState(defaultBiblePos)
          saveLastBiblePosition(defaultBiblePos.bookId, defaultBiblePos.chapter)
          registeredDeviceIdsRef.current = [deviceId]
          registeredDeviceForUidRef.current = user.uid
          setDeviceCount(1)
          setLoadedUid(user.uid)
          void setDoc(
            prefRef,
            {
              theme: initialSnapshot.theme,
              timerGoalMinutes: DEFAULT_TIMER_GOAL_MINUTES,
              readingPlan: extractAccountReadingPlan(initialSnapshot.readingSettings),
              readingSettings: initialSnapshot.readingSettings,
              lastDeviceId: deviceId,
              devices: {
                [deviceId]: initialSnapshot,
              },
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

        const remoteTimerGoalMinutes = resolveAccountTimerGoalMinutes(data)
        setTimerGoalMinutesState(remoteTimerGoalMinutes)
        saveLocalGoalMinutes(remoteTimerGoalMinutes)

        const remoteReadingPlan = resolveAccountReadingPlan(data, mergeReadingSettings)
        const resolved = resolveDevicePreferencesFromDoc(data, deviceId, mergeReadingSettings)
        const { snapshot, isRegisteredDevice, registeredDeviceIds } = resolved
        const effectiveSnapshotReadingSettings: ReadingSettings = {
          ...snapshot.readingSettings,
          ...remoteReadingPlan,
        }

        themeRef.current = snapshot.theme
        readingSettingsRef.current = effectiveSnapshotReadingSettings
        setThemeState(snapshot.theme)
        saveLocalTheme(snapshot.theme)
        setReadingSettingsState(effectiveSnapshotReadingSettings)
        saveLocalReadingSettings(effectiveSnapshotReadingSettings)

        const allIds = registeredDeviceIds.includes(deviceId)
          ? registeredDeviceIds
          : [...registeredDeviceIds, deviceId]
        registeredDeviceIdsRef.current = allIds
        setDeviceCount(Math.max(1, allIds.length))

        // Automatically register a new device using the last recorded settings from a previous device.
        const isOffline = typeof navigator !== 'undefined' && !navigator.onLine
        if (
          !isRegisteredDevice &&
          (!snap.metadata.fromCache || isOffline) &&
          registeredDeviceForUidRef.current !== user.uid
        ) {
          registeredDeviceForUidRef.current = user.uid
          const registeredSnapshot: DeviceSettingsSnapshot = {
            theme: snapshot.theme,
            readingSettings: effectiveSnapshotReadingSettings,
            updatedAt: snapshot.updatedAt > 0 ? snapshot.updatedAt : Date.now(),
          }
          void setDoc(
            prefRef,
            {
              devices: {
                [deviceId]: registeredSnapshot,
              },
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch((err) => {
            console.error('Failed to register device settings:', err)
            if (registeredDeviceForUidRef.current === user.uid) {
              registeredDeviceForUidRef.current = null
            }
          })
        } else if (isRegisteredDevice) {
          registeredDeviceForUidRef.current = user.uid
        }

        setLoadedUid(user.uid)
      },
      (err) => {
        console.error('Failed to sync user preferences:', err)
        setLoadedUid(user.uid)
      },
    )

    return unsub
  }, [user, deviceId])

  // Prefetch today's reading passages once auth and preferences are ready
  useEffect(() => {
    if (authLoading || !preferencesLoaded) return
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/read')) {
      const urlDate = new URLSearchParams(window.location.search).get('date')
      if (urlDate && urlDate !== todayKey) return
    }
    rebuildDayReadingsCache(queryClient, parseDateKey(todayKey), {
      showOt: effectiveReadingSettings.showOt,
      showWisdom: effectiveReadingSettings.showWisdom,
      showNt: effectiveReadingSettings.showNt,
      customReadingPlan: effectiveReadingSettings.customReadingPlan,
    })
  }, [
    authLoading,
    preferencesLoaded,
    queryClient,
    todayKey,
    effectiveReadingSettings.showOt,
    effectiveReadingSettings.showWisdom,
    effectiveReadingSettings.showNt,
    effectiveReadingSettings.customReadingPlan,
  ])

  const persistCurrentDeviceSnapshot = useCallback(
    async (snapshot: DeviceSettingsSnapshot) => {
      if (!db || !user) return
      await setDoc(
        userPreferencesDoc(db, user.uid),
        {
          // Keep top-level fields updated with the latest recorded device settings for new devices
          theme: snapshot.theme,
          readingSettings: snapshot.readingSettings,
          lastDeviceId: deviceId,
          devices: {
            [deviceId]: snapshot,
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    },
    [user, deviceId],
  )

  const setTheme = useCallback(
    (nextTheme: ThemeMode) => {
      if (isPublicMode) return
      themeRef.current = nextTheme
      setThemeState(nextTheme)
      saveLocalTheme(nextTheme)
      if (db && user) {
        const snapshot: DeviceSettingsSnapshot = {
          theme: nextTheme,
          readingSettings: readingSettingsRef.current,
          updatedAt: Date.now(),
        }
        void persistCurrentDeviceSnapshot(snapshot).catch((err) => {
          console.error('Failed to persist theme:', err)
        })
      }
    },
    [isPublicMode, user, persistCurrentDeviceSnapshot],
  )

  const updateReadingSettings = useCallback(
    async (patch: Partial<ReadingSettings>) => {
      if (isPublicMode) return
      const next = mergeReadingSettings(readingSettingsRef.current, patch)
      readingSettingsRef.current = next
      setHapticsEnabled(next.hapticsEnabled)
      setReadingSettingsState(next)
      saveLocalReadingSettings(next)

      if (db && user) {
        const hasReadingPlanPatch =
          'showOt' in patch ||
          'showWisdom' in patch ||
          'showNt' in patch ||
          'showSpurgeonDevotional' in patch ||
          'customReadingPlan' in patch
        const hasDeviceOnlyPatch = Object.keys(patch).some(
          (key) =>
            key !== 'showOt' &&
            key !== 'showWisdom' &&
            key !== 'showNt' &&
            key !== 'showSpurgeonDevotional' &&
            key !== 'customReadingPlan',
        )

        try {
          if (hasReadingPlanPatch && !hasDeviceOnlyPatch) {
            await setDoc(
              userPreferencesDoc(db, user.uid),
              {
                readingPlan: extractAccountReadingPlan(next),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            )
          } else {
            const snapshot: DeviceSettingsSnapshot = {
              theme: themeRef.current,
              readingSettings: next,
              updatedAt: Date.now(),
            }
            if (hasReadingPlanPatch) {
              await setDoc(
                userPreferencesDoc(db, user.uid),
                {
                  theme: snapshot.theme,
                  readingPlan: extractAccountReadingPlan(next),
                  readingSettings: snapshot.readingSettings,
                  lastDeviceId: deviceId,
                  devices: {
                    [deviceId]: snapshot,
                  },
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              )
            } else {
              await persistCurrentDeviceSnapshot(snapshot)
            }
          }
        } catch (err) {
          console.error('Failed to persist reading settings:', err)
        }
      }
    },
    [isPublicMode, user, deviceId, persistCurrentDeviceSnapshot],
  )

  const setTimerGoalMinutes = useCallback(
    async (minutes: number) => {
      if (isPublicMode) return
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
    [isPublicMode, user],
  )

  const syncSettingsToAllDevices = useCallback(async (): Promise<number> => {
    if (isPublicMode || !db || !user) return 0
    const now = Date.now()
    const snapshot: DeviceSettingsSnapshot = {
      theme: themeRef.current,
      readingSettings: readingSettingsRef.current,
      updatedAt: now,
    }
    const targetIds = Array.from(new Set([...registeredDeviceIdsRef.current, deviceId]))
    const devicesPatch: Record<string, DeviceSettingsSnapshot> = {}
    for (const id of targetIds) {
      devicesPatch[id] = snapshot
    }
    await awaitFirestoreWrite(
      setDoc(
        userPreferencesDoc(db, user.uid),
        {
          theme: snapshot.theme,
          readingPlan: extractAccountReadingPlan(snapshot.readingSettings),
          readingSettings: snapshot.readingSettings,
          lastDeviceId: deviceId,
          syncedAllAt: now,
          devices: devicesPatch,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ),
    )
    registeredDeviceIdsRef.current = targetIds
    setDeviceCount(targetIds.length)
    return targetIds.length
  }, [isPublicMode, user, deviceId])

  const setOnboardingCompleted = useCallback(
    async (completed: boolean) => {
      if (isPublicMode) return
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
    [isPublicMode, user],
  )

  const setBiblePosition = useCallback(
    (bookId: string, chapter: number) => {
      const normalized = normalizeBiblePosition({ bookId, chapter })
      setBiblePositionState((prev) =>
        prev.bookId === normalized.bookId && prev.chapter === normalized.chapter
          ? prev
          : normalized,
      )
      if (isPublicMode) return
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
    [isPublicMode, user],
  )

  const goalSeconds = Math.round((effectiveTimerGoalMinutes * 60) / 3)

  const value = useMemo(
    () => ({
      theme: effectiveTheme,
      setTheme,
      readingSettings: effectiveReadingSettings,
      updateReadingSettings,
      timerGoalMinutes: effectiveTimerGoalMinutes,
      setTimerGoalMinutes,
      goalSeconds,
      onboardingCompleted: effectiveOnboardingCompleted,
      setOnboardingCompleted,
      biblePosition,
      setBiblePosition,
      preferencesLoaded,
      deviceCount,
      syncSettingsToAllDevices,
    }),
    [
      effectiveTheme,
      setTheme,
      effectiveReadingSettings,
      updateReadingSettings,
      effectiveTimerGoalMinutes,
      setTimerGoalMinutes,
      goalSeconds,
      effectiveOnboardingCompleted,
      setOnboardingCompleted,
      biblePosition,
      setBiblePosition,
      preferencesLoaded,
      deviceCount,
      syncSettingsToAllDevices,
    ],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

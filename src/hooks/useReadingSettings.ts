import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { db } from '@/lib/firebase'

export type ReadingFontSize = 'sm' | 'base' | 'lg' | 'xl'
export type ReadingLineSpacing = 'compact' | 'normal' | 'relaxed'
export type ReadingFontFamily = 'serif' | 'modern-serif' | 'sans' | 'mono'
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
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  colorTheme: 'parchment',
  fontFamily: 'serif',
  fontSize: 'base',
  lineSpacing: 'normal',
  redLetters: false,
  showVerseNumbers: true,
  prayerViewMode: 'list',
}

const SETTINGS_STORAGE_KEY = 'devo:reading_settings'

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
  return val === 'sm' || val === 'base' || val === 'lg' || val === 'xl'
}

function isReadingLineSpacing(val: unknown): val is ReadingLineSpacing {
  return val === 'compact' || val === 'normal' || val === 'relaxed'
}

function isPrayerViewMode(val: unknown): val is PrayerViewMode {
  return val === 'list' || val === 'stack'
}

function loadLocalSettings(): ReadingSettings {
  if (typeof window === 'undefined') return DEFAULT_READING_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_READING_SETTINGS
    const parsed = JSON.parse(raw) as Partial<ReadingSettings>
    return {
      colorTheme: isColorTheme(parsed.colorTheme)
        ? parsed.colorTheme
        : DEFAULT_READING_SETTINGS.colorTheme,
      fontFamily: isReadingFontFamily(parsed.fontFamily)
        ? parsed.fontFamily
        : DEFAULT_READING_SETTINGS.fontFamily,
      fontSize: isReadingFontSize(parsed.fontSize)
        ? parsed.fontSize
        : DEFAULT_READING_SETTINGS.fontSize,
      lineSpacing: isReadingLineSpacing(parsed.lineSpacing)
        ? parsed.lineSpacing
        : DEFAULT_READING_SETTINGS.lineSpacing,
      redLetters: typeof parsed.redLetters === 'boolean' ? parsed.redLetters : DEFAULT_READING_SETTINGS.redLetters,
      showVerseNumbers:
        typeof parsed.showVerseNumbers === 'boolean'
          ? parsed.showVerseNumbers
          : DEFAULT_READING_SETTINGS.showVerseNumbers,
      prayerViewMode: isPrayerViewMode(parsed.prayerViewMode)
        ? parsed.prayerViewMode
        : DEFAULT_READING_SETTINGS.prayerViewMode,
    }
  } catch {
    return DEFAULT_READING_SETTINGS
  }
}

export function useReadingSettings() {
  const { user } = useAuth()
  const [settings, setSettings] = useState<ReadingSettings>(loadLocalSettings)

  useEffect(() => {
    if (!db || !user) return
    const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences')
    const unsub = onSnapshot(
      prefRef,
      (snap) => {
        const remote = snap.exists()
          ? (snap.data().readingSettings as Partial<ReadingSettings> | undefined)
          : undefined
        if (!remote) {
          void setDoc(
            prefRef,
            {
              readingSettings: loadLocalSettings(),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch((err) => {
            console.error('Failed to seed reading settings:', err)
          })
          return
        }
        setSettings((prev) => {
          const merged: ReadingSettings = {
            colorTheme: isColorTheme(remote.colorTheme) ? remote.colorTheme : prev.colorTheme,
            fontFamily: isReadingFontFamily(remote.fontFamily) ? remote.fontFamily : prev.fontFamily,
            fontSize: isReadingFontSize(remote.fontSize) ? remote.fontSize : prev.fontSize,
            lineSpacing: isReadingLineSpacing(remote.lineSpacing) ? remote.lineSpacing : prev.lineSpacing,
            redLetters: typeof remote.redLetters === 'boolean' ? remote.redLetters : prev.redLetters,
            showVerseNumbers:
              typeof remote.showVerseNumbers === 'boolean'
                ? remote.showVerseNumbers
                : prev.showVerseNumbers,
            prayerViewMode: isPrayerViewMode(remote.prayerViewMode)
              ? remote.prayerViewMode
              : prev.prayerViewMode,
          }
          try {
            window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged))
          } catch {
            // Ignore storage quota errors
          }
          return merged
        })
      },
      (err) => {
        console.error('Failed to sync reading settings:', err)
      },
    )
    return unsub
  }, [user])

  const updateSettings = async (patch: Partial<ReadingSettings>) => {
    const next: ReadingSettings = { ...settings, ...patch }
    setSettings(next)

    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }

    if (db && user) {
      try {
        await setDoc(
          doc(db, 'users', user.uid, 'settings', 'preferences'),
          {
            readingSettings: next,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        )
      } catch (err) {
        console.error('Failed to persist reading settings:', err)
      }
    }
  }

  return {
    settings,
    updateSettings,
  }
}

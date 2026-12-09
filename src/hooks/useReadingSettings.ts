import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { db } from '@/lib/firebase'

export type ReadingFontSize = 'sm' | 'base' | 'lg' | 'xl'
export type ReadingLineSpacing = 'compact' | 'normal' | 'relaxed'

export interface ReadingSettings {
  fontSize: ReadingFontSize
  lineSpacing: ReadingLineSpacing
  redLetters: boolean
  showVerseNumbers: boolean
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  fontSize: 'base',
  lineSpacing: 'normal',
  redLetters: false,
  showVerseNumbers: true,
}

const SETTINGS_STORAGE_KEY = 'devo:reading_settings'

function loadLocalSettings(): ReadingSettings {
  if (typeof window === 'undefined') return DEFAULT_READING_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_READING_SETTINGS
    const parsed = JSON.parse(raw) as Partial<ReadingSettings>
    return {
      fontSize:
        parsed.fontSize === 'sm' ||
        parsed.fontSize === 'base' ||
        parsed.fontSize === 'lg' ||
        parsed.fontSize === 'xl'
          ? parsed.fontSize
          : DEFAULT_READING_SETTINGS.fontSize,
      lineSpacing:
        parsed.lineSpacing === 'compact' ||
        parsed.lineSpacing === 'normal' ||
        parsed.lineSpacing === 'relaxed'
          ? parsed.lineSpacing
          : DEFAULT_READING_SETTINGS.lineSpacing,
      redLetters: typeof parsed.redLetters === 'boolean' ? parsed.redLetters : DEFAULT_READING_SETTINGS.redLetters,
      showVerseNumbers:
        typeof parsed.showVerseNumbers === 'boolean'
          ? parsed.showVerseNumbers
          : DEFAULT_READING_SETTINGS.showVerseNumbers,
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
    const unsub = onSnapshot(prefRef, (snap) => {
      if (!snap.exists()) return
      const remote = snap.data().readingSettings as Partial<ReadingSettings> | undefined
      if (!remote) return
      setSettings((prev) => {
        const merged: ReadingSettings = {
          fontSize: remote.fontSize ?? prev.fontSize,
          lineSpacing: remote.lineSpacing ?? prev.lineSpacing,
          redLetters: remote.redLetters ?? prev.redLetters,
          showVerseNumbers: remote.showVerseNumbers ?? prev.showVerseNumbers,
        }
        try {
          window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged))
        } catch {
          // Ignore storage quota errors
        }
        return merged
      })
    })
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
      await setDoc(
        doc(db, 'users', user.uid, 'settings', 'preferences'),
        {
          readingSettings: next,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    }
  }

  return {
    settings,
    updateSettings,
  }
}

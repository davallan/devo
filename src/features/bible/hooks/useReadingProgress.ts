import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'

const PROGRESS_KEY_PREFIX = 'devo:reading_progress:'

function loadLocalCompletedIds(dateKey: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(`${PROGRESS_KEY_PREFIX}${dateKey}`)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function useReadingProgress(dateKey: string) {
  const { user } = useAuth()
  const scopeKey = `${user?.uid ?? 'local'}:${dateKey}`
  const [progressState, setProgressState] = useState<{ scopeKey: string; ids: string[] }>(() => ({
    scopeKey,
    ids: loadLocalCompletedIds(dateKey),
  }))

  useEffect(() => {
    if (!db || !user) return

    const ref = doc(db, 'users', user.uid, 'readingProgress', dateKey)
    const unsub = onSnapshot(ref, (snap) => {
      const nextIds = snap.exists()
        ? Array.isArray(snap.data().completedPassages)
          ? (snap.data().completedPassages as string[])
          : []
        : []
      setProgressState({ scopeKey, ids: nextIds })
    })
    return unsub
  }, [user, dateKey, scopeKey])

  const completedIds =
    !db || !user
      ? progressState.scopeKey === scopeKey
        ? progressState.ids
        : loadLocalCompletedIds(dateKey)
      : progressState.scopeKey === scopeKey
        ? progressState.ids
        : []

  const togglePassage = async (passageId: string) => {
    const next = completedIds.includes(passageId)
      ? completedIds.filter((id) => id !== passageId)
      : [...completedIds, passageId]

    setProgressState({ scopeKey, ids: next })

    if (!db || !user) {
      try {
        window.localStorage.setItem(`${PROGRESS_KEY_PREFIX}${dateKey}`, JSON.stringify(next))
      } catch {
        // Ignore storage quota errors
      }
      return
    }

    await setDoc(
      doc(db, 'users', user.uid, 'readingProgress', dateKey),
      {
        completedPassages: next,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  }

  return {
    completedIds,
    togglePassage,
  }
}

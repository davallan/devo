import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'

export function useReadingProgress(dateKey: string) {
  const { user } = useAuth()
  const scopeKey = `${user?.uid ?? ''}:${dateKey}`
  const [progressState, setProgressState] = useState<{ scopeKey: string; ids: string[] }>({
    scopeKey,
    ids: [],
  })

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

  const completedIds = progressState.scopeKey === scopeKey ? progressState.ids : []

  const togglePassage = async (passageId: string) => {
    if (!db || !user) return

    const next = completedIds.includes(passageId)
      ? completedIds.filter((id) => id !== passageId)
      : [...completedIds, passageId]

    setProgressState({ scopeKey, ids: next })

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

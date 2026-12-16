import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { arrayRemove, arrayUnion, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

const LOCAL_PROGRESS_PREFIX = 'devo:reading_progress:'
const LOCAL_PROGRESS_EVENT = 'devo:reading-progress-updated'

function loadLocalProgress(dateKey: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PROGRESS_PREFIX}${dateKey}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function saveLocalProgress(dateKey: string, ids: string[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${LOCAL_PROGRESS_PREFIX}${dateKey}`, JSON.stringify(ids))
    window.dispatchEvent(
      new CustomEvent(LOCAL_PROGRESS_EVENT, { detail: { dateKey, ids } }),
    )
  } catch {
    // Ignore storage quota errors
  }
}

export async function markPassageCompleteAndReadIds(
  uid: string | null,
  dateKey: string,
  passageId: string,
): Promise<string[]> {
  if (!db) {
    const existing = loadLocalProgress(dateKey)
    const next = existing.includes(passageId) ? existing : [...existing, passageId]
    saveLocalProgress(dateKey, next)
    return next
  }
  if (!uid) return []

  const ref = doc(db, 'users', uid, 'readingProgress', dateKey)
  const snap = await getDoc(ref)
  const existing =
    snap.exists() && Array.isArray(snap.data().completedPassages)
      ? (snap.data().completedPassages as string[])
      : []
  const next = existing.includes(passageId) ? existing : [...existing, passageId]
  await awaitFirestoreWrite(
    setDoc(
      ref,
      {
        completedPassages: arrayUnion(passageId),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ),
  )
  return next
}

export function useReadingProgress(dateKey: string) {
  const { user } = useAuth()
  const isLocalOnly = !db
  const scopeKey = `${user?.uid ?? (isLocalOnly ? 'local' : '')}:${dateKey}`
  const [progressState, setProgressState] = useState<{ scopeKey: string; ids: string[] }>(() => ({
    scopeKey,
    ids: isLocalOnly ? loadLocalProgress(dateKey) : [],
  }))

  useEffect(() => {
    if (!isLocalOnly) return
    const handleLocalUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ dateKey: string; ids: string[] }>).detail
      if (detail?.dateKey === dateKey) {
        setProgressState({ scopeKey, ids: detail.ids })
      }
    }
    window.addEventListener(LOCAL_PROGRESS_EVENT, handleLocalUpdate)
    return () => window.removeEventListener(LOCAL_PROGRESS_EVENT, handleLocalUpdate)
  }, [isLocalOnly, dateKey, scopeKey])

  useEffect(() => {
    if (!db || !user) return

    const ref = doc(db, 'users', user.uid, 'readingProgress', dateKey)
    const unsub = onSnapshot(
      ref,
      (snap) => {
        const nextIds = snap.exists()
          ? Array.isArray(snap.data().completedPassages)
            ? (snap.data().completedPassages as string[])
            : []
          : []
        setProgressState({ scopeKey, ids: nextIds })
      },
      (err) => {
        console.error('Failed to sync reading progress:', err)
      },
    )
    return unsub
  }, [user, dateKey, scopeKey])

  const completedIds = useMemo(
    () =>
      progressState.scopeKey === scopeKey
        ? progressState.ids
        : isLocalOnly
          ? loadLocalProgress(dateKey)
          : [],
    [dateKey, isLocalOnly, progressState.ids, progressState.scopeKey, scopeKey],
  )

  const completedIdsRef = useRef(completedIds)
  const activeScopeKeyRef = useRef(scopeKey)
  useEffect(() => {
    completedIdsRef.current = completedIds
  }, [completedIds])
  useEffect(() => {
    activeScopeKeyRef.current = scopeKey
  }, [scopeKey])

  const togglePassage = useCallback(
    async (passageId: string) => {
      const previous = completedIdsRef.current
      const wasCompleted = previous.includes(passageId)
      const next = wasCompleted
        ? previous.filter((id) => id !== passageId)
        : [...previous, passageId]

      completedIdsRef.current = next
      setProgressState({ scopeKey, ids: next })

      if (isLocalOnly) {
        saveLocalProgress(dateKey, next)
        return
      }

      if (!db || !user) return

      try {
        await awaitFirestoreWrite(
          setDoc(
            doc(db, 'users', user.uid, 'readingProgress', dateKey),
            {
              completedPassages: wasCompleted ? arrayRemove(passageId) : arrayUnion(passageId),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ),
        )
      } catch (err) {
        console.error('Failed to persist reading progress:', err)
        if (activeScopeKeyRef.current === scopeKey) {
          const rolledBack = wasCompleted
            ? completedIdsRef.current.includes(passageId)
              ? completedIdsRef.current
              : [...completedIdsRef.current, passageId]
            : completedIdsRef.current.filter((id) => id !== passageId)
          completedIdsRef.current = rolledBack
          setProgressState({ scopeKey, ids: rolledBack })
        }
      }
    },
    [dateKey, isLocalOnly, scopeKey, user],
  )

  return {
    completedIds,
    togglePassage,
  }
}

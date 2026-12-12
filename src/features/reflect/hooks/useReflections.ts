import { useEffect, useState } from 'react'
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'
import { toMillis } from '@/lib/firestore'

export interface ReflectionEntry {
  dateKey: string
  title: string
  body: string
  updatedAt: number
}

export function useReflections(dateKey: string) {
  const { user } = useAuth()
  const [remoteState, setRemoteState] = useState<{
    uid: string
    entries: Record<string, ReflectionEntry>
  } | null>(null)

  useEffect(() => {
    if (!db || !user) return

    const firestore = db
    const uid = user.uid
    const q = query(collection(firestore, 'users', uid, 'reflections'), orderBy('dateKey', 'desc'))
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const next: Record<string, ReflectionEntry> = {}
        for (const d of snapshot.docs) {
          const data = d.data()
          const key = String(data.dateKey ?? d.id)
          next[key] = {
            dateKey: key,
            title: String(data.title ?? ''),
            body: String(data.body ?? ''),
            updatedAt: toMillis(data.updatedAt),
          }
        }
        setRemoteState({ uid, entries: next })
      },
      (err) => {
        console.error('Failed to sync reflections:', err)
        setRemoteState({ uid, entries: {} })
      },
    )

    return unsub
  }, [user])

  const entriesByDate = user && remoteState?.uid === user.uid ? remoteState.entries : {}
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid

  const currentEntry = entriesByDate[dateKey] ?? null

  const recentEntries = Object.values(entriesByDate)
    .filter((e) => e.title.trim() || e.body.trim())
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))

  const deleteReflection = async (targetDateKey: string) => {
    if (!db || !user) return
    const next = { ...entriesByDate }
    delete next[targetDateKey]

    setRemoteState({ uid: user.uid, entries: next })
    await deleteDoc(doc(db, 'users', user.uid, 'reflections', targetDateKey))
  }

  const saveReflection = async (targetDateKey: string, title: string, body: string) => {
    if (!db || !user) return
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    if (!cleanTitle && !cleanBody) {
      await deleteReflection(targetDateKey)
      return
    }

    const next = {
      ...entriesByDate,
      [targetDateKey]: {
        dateKey: targetDateKey,
        title: cleanTitle,
        body: cleanBody,
        updatedAt: Date.now(),
      },
    }

    setRemoteState({ uid: user.uid, entries: next })
    await setDoc(
      doc(db, 'users', user.uid, 'reflections', targetDateKey),
      {
        dateKey: targetDateKey,
        title: cleanTitle,
        body: cleanBody,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  }

  return {
    currentEntry,
    recentEntries,
    loading,
    saveReflection,
    deleteReflection,
  }
}

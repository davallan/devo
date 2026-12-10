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

const LOCAL_KEY = 'devo:local_reflections'

function loadLocalReflections(): Record<string, ReflectionEntry> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, ReflectionEntry>
  } catch {
    return {}
  }
}

function saveLocalReflections(map: Record<string, ReflectionEntry>): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

export function useReflections(dateKey: string) {
  const { user } = useAuth()
  const [localEntries, setLocalEntries] =
    useState<Record<string, ReflectionEntry>>(loadLocalReflections)
  const [remoteState, setRemoteState] = useState<{
    uid: string
    entries: Record<string, ReflectionEntry>
  } | null>(null)

  const isRemote = Boolean(db && user)

  useEffect(() => {
    if (!db || !user) return

    const firestore = db
    const uid = user.uid
    const q = query(collection(firestore, 'users', uid, 'reflections'), orderBy('dateKey', 'desc'))
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          const local = loadLocalReflections()
          const localValues = Object.values(local).filter((e) => e.title.trim() || e.body.trim())
          if (localValues.length > 0) {
            setRemoteState({ uid, entries: local })
            for (const entry of localValues) {
              void setDoc(
                doc(firestore, 'users', uid, 'reflections', entry.dateKey),
                {
                  dateKey: entry.dateKey,
                  title: entry.title.trim(),
                  body: entry.body.trim(),
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              ).catch((err) => {
                console.error('Failed to migrate local reflection:', err)
              })
            }
            return
          }
        }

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
        saveLocalReflections(next)
      },
      (err) => {
        console.error('Failed to sync reflections:', err)
        setRemoteState({ uid, entries: loadLocalReflections() })
      },
    )

    return unsub
  }, [user])

  const entriesByDate = isRemote
    ? remoteState?.uid === user!.uid
      ? remoteState.entries
      : loadLocalReflections()
    : localEntries
  const loading = isRemote ? remoteState?.uid !== user!.uid : false

  const currentEntry = entriesByDate[dateKey] ?? null

  const recentEntries = Object.values(entriesByDate)
    .filter((e) => e.title.trim() || e.body.trim())
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))

  const deleteReflection = async (targetDateKey: string) => {
    const next = { ...entriesByDate }
    delete next[targetDateKey]
    saveLocalReflections(next)

    if (!db || !user) {
      setLocalEntries(next)
      return
    }

    setRemoteState({ uid: user.uid, entries: next })
    await deleteDoc(doc(db, 'users', user.uid, 'reflections', targetDateKey))
  }

  const saveReflection = async (targetDateKey: string, title: string, body: string) => {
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
    saveLocalReflections(next)

    if (!db || !user) {
      setLocalEntries(next)
      return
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

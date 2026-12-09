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
  type Timestamp,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { db } from '@/lib/firebase'

export interface ReflectionEntry {
  dateKey: string
  title: string
  body: string
  updatedAt: number
}

const LOCAL_KEY = 'devo:local_reflections'

function loadLocalReflections(): Record<string, ReflectionEntry> {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, ReflectionEntry>
  } catch {
    return {}
  }
}

function saveLocalReflections(map: Record<string, ReflectionEntry>) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

function toMillis(val: Timestamp | number | null | undefined): number {
  if (!val) return Date.now()
  if (typeof val === 'number') return val
  return val.toMillis()
}

export function useReflections(dateKey: string) {
  const { user } = useAuth()
  const [entriesByDate, setEntriesByDate] = useState<Record<string, ReflectionEntry>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!db || !user) {
      setEntriesByDate(loadLocalReflections())
      setLoading(false)
      return
    }

    setLoading(true)
    const q = query(collection(db, 'users', user.uid, 'reflections'), orderBy('dateKey', 'desc'))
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
        setEntriesByDate(next)
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )

    return unsub
  }, [user])

  const currentEntry = entriesByDate[dateKey] ?? null

  const recentEntries = Object.values(entriesByDate)
    .filter((e) => e.title.trim() || e.body.trim())
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))

  const saveReflection = async (targetDateKey: string, title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    if (!cleanTitle && !cleanBody) {
      await deleteReflection(targetDateKey)
      return
    }

    if (!db || !user) {
      const next = {
        ...entriesByDate,
        [targetDateKey]: {
          dateKey: targetDateKey,
          title: cleanTitle,
          body: cleanBody,
          updatedAt: Date.now(),
        },
      }
      setEntriesByDate(next)
      saveLocalReflections(next)
      return
    }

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

  const deleteReflection = async (targetDateKey: string) => {
    if (!db || !user) {
      const next = { ...entriesByDate }
      delete next[targetDateKey]
      setEntriesByDate(next)
      saveLocalReflections(next)
      return
    }

    await deleteDoc(doc(db, 'users', user.uid, 'reflections', targetDateKey))
  }

  return {
    currentEntry,
    recentEntries,
    loading,
    saveReflection,
    deleteReflection,
  }
}

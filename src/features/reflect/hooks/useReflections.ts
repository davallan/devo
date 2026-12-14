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

interface ReflectionEntry {
  dateKey: string
  title: string
  body: string
  updatedAt: number
}

const LOCAL_REFLECTIONS_KEY = 'devo:reflections:local:v1'

function loadLocalReflections(): Record<string, ReflectionEntry> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_REFLECTIONS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const clean: Record<string, ReflectionEntry> = {}
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue
      const item = val as Partial<ReflectionEntry>
      clean[key] = {
        dateKey: typeof item.dateKey === 'string' ? item.dateKey : key,
        title: typeof item.title === 'string' ? item.title : '',
        body: typeof item.body === 'string' ? item.body : '',
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      }
    }
    return clean
  } catch {
    return {}
  }
}

function saveLocalReflections(entries: Record<string, ReflectionEntry>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_REFLECTIONS_KEY, JSON.stringify(entries))
  } catch {
    // Ignore storage quota errors
  }
}

/** Merges legacy reflection titles cleanly with body markdown so older titles are never lost. */
export function formatReflectionBody(
  entry: { title: string; body: string } | null | undefined,
): string {
  if (!entry) return ''
  const title = entry.title.trim()
  const body = entry.body.trim()
  if (title && body) return `# ${title}\n\n${body}`
  return body || title
}

export function useReflections(dateKey: string) {
  const { user } = useAuth()
  const isLocalOnly = !db
  const [localEntries, setLocalEntries] = useState<Record<string, ReflectionEntry>>(() =>
    isLocalOnly ? loadLocalReflections() : {},
  )
  const [remoteState, setRemoteState] = useState<{
    uid: string
    entries: Record<string, ReflectionEntry>
    error: string | null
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
        setRemoteState({ uid, entries: next, error: null })
      },
      (err) => {
        console.error('Failed to sync reflections:', err)
        setRemoteState((prev) => ({
          uid,
          entries: prev?.uid === uid ? prev.entries : {},
          error: 'Could not sync reflections. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user])

  const entriesByDate = isLocalOnly
    ? localEntries
    : user && remoteState?.uid === user.uid
      ? remoteState.entries
      : {}
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid
  const syncError =
    !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  const currentEntry = entriesByDate[dateKey] ?? null

  const recentEntries = Object.values(entriesByDate)
    .filter((e) => e.title.trim() || e.body.trim())
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))

  const deleteReflection = async (targetDateKey: string) => {
    const previousEntries = entriesByDate
    const next = { ...previousEntries }
    delete next[targetDateKey]

    if (isLocalOnly) {
      setLocalEntries(next)
      saveLocalReflections(next)
      return
    }
    if (!db || !user) return

    setRemoteState({ uid: user.uid, entries: next, error: null })
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'reflections', targetDateKey))
    } catch (err) {
      setRemoteState({ uid: user.uid, entries: previousEntries, error: null })
      throw err
    }
  }

  const saveReflection = async (targetDateKey: string, title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    if (!cleanTitle && !cleanBody) {
      await deleteReflection(targetDateKey)
      return
    }

    const previousEntries = entriesByDate
    const next = {
      ...previousEntries,
      [targetDateKey]: {
        dateKey: targetDateKey,
        title: cleanTitle,
        body: cleanBody,
        updatedAt: Date.now(),
      },
    }

    if (isLocalOnly) {
      setLocalEntries(next)
      saveLocalReflections(next)
      return
    }
    if (!db || !user) return

    setRemoteState({ uid: user.uid, entries: next, error: null })
    try {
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
    } catch (err) {
      setRemoteState({ uid: user.uid, entries: previousEntries, error: null })
      throw err
    }
  }

  return {
    currentEntry,
    recentEntries,
    loading,
    syncError,
    saveReflection,
    deleteReflection,
  }
}

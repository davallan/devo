import { useEffect, useRef, useState } from 'react'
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
import { awaitFirestoreWrite, toMillis } from '@/lib/firestore'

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
  const activeUidRef = useRef(user?.uid ?? null)
  const snapshotVersionRef = useRef(0)
  const dateVersionRef = useRef<Record<string, number>>({})

  useEffect(() => {
    activeUidRef.current = user?.uid ?? null
  }, [user])

  useEffect(() => {
    if (!db || !user) return

    const firestore = db
    const uid = user.uid
    const q = query(collection(firestore, 'users', uid, 'reflections'), orderBy('dateKey', 'desc'))
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        snapshotVersionRef.current += 1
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
    if (isLocalOnly) {
      setLocalEntries((prev) => {
        const next = { ...prev }
        delete next[targetDateKey]
        saveLocalReflections(next)
        return next
      })
      return
    }
    if (!db || !user) return

    const uid = user.uid
    const previousEntry = entriesByDate[targetDateKey]
    const snapVer = snapshotVersionRef.current
    const dateVer = (dateVersionRef.current[targetDateKey] ?? 0) + 1
    dateVersionRef.current[targetDateKey] = dateVer

    setRemoteState((prev) => {
      const base = prev?.uid === uid ? prev.entries : entriesByDate
      const next = { ...base }
      delete next[targetDateKey]
      return { uid, entries: next, error: null }
    })

    try {
      await awaitFirestoreWrite(deleteDoc(doc(db, 'users', uid, 'reflections', targetDateKey)))
    } catch (err) {
      if (
        activeUidRef.current === uid &&
        snapshotVersionRef.current === snapVer &&
        dateVersionRef.current[targetDateKey] === dateVer
      ) {
        setRemoteState((prev) => {
          if (!prev || prev.uid !== uid) return prev
          const restored = { ...prev.entries }
          if (previousEntry) restored[targetDateKey] = previousEntry
          else delete restored[targetDateKey]
          return { uid, entries: restored, error: null }
        })
      }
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

    const nextEntry: ReflectionEntry = {
      dateKey: targetDateKey,
      title: cleanTitle,
      body: cleanBody,
      updatedAt: Date.now(),
    }

    if (isLocalOnly) {
      setLocalEntries((prev) => {
        const next = { ...prev, [targetDateKey]: nextEntry }
        saveLocalReflections(next)
        return next
      })
      return
    }
    if (!db || !user) return

    const uid = user.uid
    const previousEntry = entriesByDate[targetDateKey]
    const snapVer = snapshotVersionRef.current
    const dateVer = (dateVersionRef.current[targetDateKey] ?? 0) + 1
    dateVersionRef.current[targetDateKey] = dateVer

    setRemoteState((prev) => {
      const base = prev?.uid === uid ? prev.entries : entriesByDate
      return {
        uid,
        entries: { ...base, [targetDateKey]: nextEntry },
        error: null,
      }
    })

    try {
      await awaitFirestoreWrite(
        setDoc(
          doc(db, 'users', uid, 'reflections', targetDateKey),
          {
            dateKey: targetDateKey,
            title: cleanTitle,
            body: cleanBody,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        ),
      )
    } catch (err) {
      if (
        activeUidRef.current === uid &&
        snapshotVersionRef.current === snapVer &&
        dateVersionRef.current[targetDateKey] === dateVer
      ) {
        setRemoteState((prev) => {
          if (!prev || prev.uid !== uid) return prev
          const restored = { ...prev.entries }
          if (previousEntry) restored[targetDateKey] = previousEntry
          else delete restored[targetDateKey]
          return { uid, entries: restored, error: null }
        })
      }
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

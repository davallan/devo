import { useEffect, useRef, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite, toMillis } from '@/lib/firestore'

export interface PrayerItem {
  id: string
  title: string
  body: string
  sortOrder?: number
  createdAt: number
  updatedAt: number
}

const LOCAL_PRAYERS_KEY = 'devo:prayers:local:v1'

function sortPrayers(items: PrayerItem[]): PrayerItem[] {
  return [...items].sort((a, b) => {
    const aHas = typeof a.sortOrder === 'number'
    const bHas = typeof b.sortOrder === 'number'
    if (aHas && bHas && a.sortOrder !== b.sortOrder) return a.sortOrder! - b.sortOrder!
    if (aHas !== bHas) return aHas ? -1 : 1
    return b.createdAt - a.createdAt
  })
}

function loadLocalPrayers(): PrayerItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LOCAL_PRAYERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const clean = parsed
      .filter((item): item is Partial<PrayerItem> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
        title: typeof item.title === 'string' ? item.title : '',
        body: typeof item.body === 'string' ? item.body : '',
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : undefined,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      }))
    return sortPrayers(clean)
  } catch {
    return []
  }
}

function saveLocalPrayers(items: PrayerItem[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_PRAYERS_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage quota errors
  }
}

export function usePrayers() {
  const { user } = useAuth()
  const isLocalOnly = !db
  const [localPrayers, setLocalPrayers] = useState<PrayerItem[]>(() =>
    isLocalOnly ? loadLocalPrayers() : [],
  )
  const [remoteState, setRemoteState] = useState<{
    uid: string
    items: PrayerItem[]
    error: string | null
  } | null>(null)
  const reorderSeqRef = useRef(0)
  const activeUidRef = useRef(user?.uid ?? null)

  useEffect(() => {
    activeUidRef.current = user?.uid ?? null
  }, [user])

  useEffect(() => {
    if (!db || !user) return

    const q = query(collection(db, 'users', user.uid, 'prayers'), orderBy('createdAt', 'desc'))
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        reorderSeqRef.current += 1
        const items: PrayerItem[] = snapshot.docs.map((d) => {
          const data = d.data()
          return {
            id: d.id,
            title: String(data.title ?? ''),
            body: String(data.body ?? ''),
            sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : undefined,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          }
        })
        setRemoteState({ uid: user.uid, items: sortPrayers(items), error: null })
      },
      (err) => {
        console.error('Failed to sync prayers:', err)
        setRemoteState((prev) => ({
          uid: user.uid,
          items: prev?.uid === user.uid ? prev.items : [],
          error: 'Could not sync prayers. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user])

  const prayers = isLocalOnly
    ? localPrayers
    : user && remoteState?.uid === user.uid
      ? remoteState.items
      : []
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid
  const syncError =
    !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  const addPrayer = async (title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()
    if (!cleanTitle && !cleanBody) return

    const minSortOrder = prayers.reduce(
      (min, p) => (typeof p.sortOrder === 'number' ? Math.min(min, p.sortOrder) : min),
      0,
    )
    const nextSortOrder = minSortOrder - 1

    if (isLocalOnly) {
      const now = Date.now()
      const next = sortPrayers([
        ...localPrayers,
        {
          id: crypto.randomUUID(),
          title: cleanTitle,
          body: cleanBody,
          sortOrder: nextSortOrder,
          createdAt: now,
          updatedAt: now,
        },
      ])
      setLocalPrayers(next)
      saveLocalPrayers(next)
      return
    }

    if (!db || !user) return
    await awaitFirestoreWrite(
      addDoc(collection(db, 'users', user.uid, 'prayers'), {
        title: cleanTitle,
        body: cleanBody,
        sortOrder: nextSortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    )
  }

  const updatePrayer = async (id: string, title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    if (isLocalOnly) {
      const now = Date.now()
      const next = localPrayers.map((p) =>
        p.id === id ? { ...p, title: cleanTitle, body: cleanBody, updatedAt: now } : p,
      )
      setLocalPrayers(next)
      saveLocalPrayers(next)
      return
    }

    if (!db || !user) return
    await awaitFirestoreWrite(
      updateDoc(doc(db, 'users', user.uid, 'prayers', id), {
        title: cleanTitle,
        body: cleanBody,
        updatedAt: serverTimestamp(),
      }),
    )
  }

  const deletePrayer = async (id: string) => {
    if (isLocalOnly) {
      const next = localPrayers.filter((p) => p.id !== id)
      setLocalPrayers(next)
      saveLocalPrayers(next)
      return
    }

    if (!db || !user) return
    await awaitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'prayers', id)))
  }

  const reorderPrayers = async (orderedIds: string[]) => {
    const existingIds = new Set(prayers.map((p) => p.id))
    const validIds = orderedIds.filter((id) => existingIds.has(id))
    if (validIds.length === 0) return

    const orderMap = new Map(validIds.map((id, index) => [id, index]))
    const previous = prayers
    const updated = sortPrayers(
      previous.map((p) =>
        orderMap.has(p.id) ? { ...p, sortOrder: orderMap.get(p.id)! } : p,
      ),
    )

    if (isLocalOnly) {
      setLocalPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    if (!db || !user) return
    const uid = user.uid
    const seq = ++reorderSeqRef.current
    setRemoteState({ uid, items: updated, error: null })
    const batch = writeBatch(db)
    for (const [id, sortOrder] of orderMap) {
      batch.update(doc(db, 'users', uid, 'prayers', id), { sortOrder })
    }
    try {
      await awaitFirestoreWrite(batch.commit())
    } catch (err) {
      if (reorderSeqRef.current === seq && activeUidRef.current === uid) {
        setRemoteState({ uid, items: previous, error: null })
      }
      throw err
    }
  }

  return {
    prayers,
    loading,
    syncError,
    addPrayer,
    updatePrayer,
    deletePrayer,
    reorderPrayers,
  }
}

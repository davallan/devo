import { useEffect, useState } from 'react'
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
import { toMillis } from '@/lib/firestore'

export interface PrayerItem {
  id: string
  title: string
  body: string
  sortOrder?: number
  createdAt: number
  updatedAt: number
}

function sortPrayers(items: PrayerItem[]): PrayerItem[] {
  return [...items].sort((a, b) => {
    const aHas = typeof a.sortOrder === 'number'
    const bHas = typeof b.sortOrder === 'number'
    if (aHas && bHas) return a.sortOrder! - b.sortOrder!
    if (aHas !== bHas) return aHas ? 1 : -1
    return b.createdAt - a.createdAt
  })
}

export function usePrayers() {
  const { user } = useAuth()
  const [remoteState, setRemoteState] = useState<{ uid: string; items: PrayerItem[] } | null>(null)

  useEffect(() => {
    if (!db || !user) return

    const q = query(collection(db, 'users', user.uid, 'prayers'), orderBy('createdAt', 'desc'))
    const unsub = onSnapshot(
      q,
      (snapshot) => {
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
        setRemoteState({ uid: user.uid, items: sortPrayers(items) })
      },
      () => {
        setRemoteState({ uid: user.uid, items: [] })
      },
    )

    return unsub
  }, [user])

  const prayers = user && remoteState?.uid === user.uid ? remoteState.items : []
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid

  const addPrayer = async (title: string, body: string) => {
    if (!db || !user) return
    const cleanTitle = title.trim()
    const cleanBody = body.trim()
    if (!cleanTitle && !cleanBody) return

    const minSortOrder = prayers.reduce(
      (min, p) => (typeof p.sortOrder === 'number' ? Math.min(min, p.sortOrder) : min),
      0,
    )
    const nextSortOrder = minSortOrder - 1

    await addDoc(collection(db, 'users', user.uid, 'prayers'), {
      title: cleanTitle,
      body: cleanBody,
      sortOrder: nextSortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  }

  const updatePrayer = async (id: string, title: string, body: string) => {
    if (!db || !user) return
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    await updateDoc(doc(db, 'users', user.uid, 'prayers', id), {
      title: cleanTitle,
      body: cleanBody,
      updatedAt: serverTimestamp(),
    })
  }

  const deletePrayer = async (id: string) => {
    if (!db || !user) return
    await deleteDoc(doc(db, 'users', user.uid, 'prayers', id))
  }

  const reorderPrayers = async (orderedIds: string[]) => {
    if (!db || !user) return
    const orderMap = new Map(orderedIds.map((id, index) => [id, index]))
    const updated = sortPrayers(
      prayers.map((p) =>
        orderMap.has(p.id) ? { ...p, sortOrder: orderMap.get(p.id)! } : p,
      ),
    )

    setRemoteState({ uid: user.uid, items: updated })
    const batch = writeBatch(db)
    for (const [id, sortOrder] of orderMap) {
      batch.update(doc(db, 'users', user.uid, 'prayers', id), { sortOrder })
    }
    await batch.commit()
  }

  return {
    prayers,
    loading,
    addPrayer,
    updatePrayer,
    deletePrayer,
    reorderPrayers,
  }
}

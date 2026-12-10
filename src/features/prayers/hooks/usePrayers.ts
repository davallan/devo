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

const LOCAL_KEY = 'devo:local_prayers'

function loadLocalPrayers(): PrayerItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Array<Partial<PrayerItem>>
    return sortPrayers(
      parsed.map((p) => ({
        id: String(p.id ?? ''),
        title: String(p.title ?? ''),
        body: String(p.body ?? ''),
        sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : undefined,
        createdAt: p.createdAt ?? Date.now(),
        updatedAt: p.updatedAt ?? Date.now(),
      })),
    )
  } catch {
    return []
  }
}

function saveLocalPrayers(items: PrayerItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage errors
  }
}

export function usePrayers() {
  const { user } = useAuth()
  const [localPrayers, setLocalPrayers] = useState<PrayerItem[]>(loadLocalPrayers)
  const [remoteState, setRemoteState] = useState<{ uid: string; items: PrayerItem[] } | null>(null)

  const isRemote = Boolean(db && user)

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

  const prayers = isRemote
    ? remoteState?.uid === user!.uid
      ? remoteState.items
      : []
    : localPrayers
  const loading = isRemote ? remoteState?.uid !== user!.uid : false

  const addPrayer = async (title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()
    if (!cleanTitle && !cleanBody) return

    const minSortOrder = prayers.reduce(
      (min, p) => (typeof p.sortOrder === 'number' ? Math.min(min, p.sortOrder) : min),
      0,
    )
    const nextSortOrder = minSortOrder - 1

    if (!db || !user) {
      const now = Date.now()
      const next: PrayerItem = {
        id: crypto.randomUUID(),
        title: cleanTitle,
        body: cleanBody,
        sortOrder: nextSortOrder,
        createdAt: now,
        updatedAt: now,
      }
      const updated = [next, ...localPrayers]
      setLocalPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    await addDoc(collection(db, 'users', user.uid, 'prayers'), {
      title: cleanTitle,
      body: cleanBody,
      sortOrder: nextSortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  }

  const updatePrayer = async (id: string, title: string, body: string) => {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()

    if (!db || !user) {
      const updated = localPrayers.map((p) =>
        p.id === id ? { ...p, title: cleanTitle, body: cleanBody, updatedAt: Date.now() } : p,
      )
      setLocalPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    await updateDoc(doc(db, 'users', user.uid, 'prayers', id), {
      title: cleanTitle,
      body: cleanBody,
      updatedAt: serverTimestamp(),
    })
  }

  const deletePrayer = async (id: string) => {
    if (!db || !user) {
      const updated = localPrayers.filter((p) => p.id !== id)
      setLocalPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    await deleteDoc(doc(db, 'users', user.uid, 'prayers', id))
  }

  const reorderPrayers = async (orderedIds: string[]) => {
    const orderMap = new Map(orderedIds.map((id, index) => [id, index]))
    const updated = sortPrayers(
      prayers.map((p) =>
        orderMap.has(p.id) ? { ...p, sortOrder: orderMap.get(p.id)! } : p,
      ),
    )

    if (!db || !user) {
      setLocalPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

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

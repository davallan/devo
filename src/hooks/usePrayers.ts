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
  type Timestamp,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { db } from '@/lib/firebase'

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

function saveLocalPrayers(items: PrayerItem[]) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage errors
  }
}

function toMillis(val: Timestamp | number | null | undefined): number {
  if (!val) return Date.now()
  if (typeof val === 'number') return val
  return val.toMillis()
}

export function usePrayers() {
  const { user } = useAuth()
  const [prayers, setPrayers] = useState<PrayerItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!db || !user) {
      setPrayers(loadLocalPrayers())
      setLoading(false)
      return
    }

    setLoading(true)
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
        setPrayers(sortPrayers(items))
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )

    return unsub
  }, [user])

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
      const updated = [next, ...prayers]
      setPrayers(updated)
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
      const updated = prayers.map((p) =>
        p.id === id ? { ...p, title: cleanTitle, body: cleanBody, updatedAt: Date.now() } : p,
      )
      setPrayers(updated)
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
      const updated = prayers.filter((p) => p.id !== id)
      setPrayers(updated)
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
    setPrayers(updated)

    if (!db || !user) {
      saveLocalPrayers(updated)
      return
    }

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

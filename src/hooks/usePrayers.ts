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
  type Timestamp,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { db } from '@/lib/firebase'

export interface PrayerItem {
  id: string
  title: string
  body: string
  archived: boolean
  archivedAt: number | null
  createdAt: number
  updatedAt: number
}

const LOCAL_KEY = 'devo:local_prayers'

function loadLocalPrayers(): PrayerItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Array<Partial<PrayerItem> & { answered?: boolean; answeredAt?: number | null }>
    return parsed.map((p) => ({
      id: String(p.id ?? ''),
      title: String(p.title ?? ''),
      body: String(p.body ?? ''),
      archived: Boolean(p.archived ?? p.answered),
      archivedAt: p.archivedAt ?? p.answeredAt ?? null,
      createdAt: p.createdAt ?? Date.now(),
      updatedAt: p.updatedAt ?? Date.now(),
    }))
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
            archived: Boolean(data.archived ?? data.answered),
            archivedAt: data.archivedAt
              ? toMillis(data.archivedAt)
              : data.answeredAt
                ? toMillis(data.answeredAt)
                : null,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          }
        })
        setPrayers(items)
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

    if (!db || !user) {
      const now = Date.now()
      const next: PrayerItem = {
        id: crypto.randomUUID(),
        title: cleanTitle,
        body: cleanBody,
        archived: false,
        archivedAt: null,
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
      archived: false,
      archivedAt: null,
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

  const toggleArchived = async (id: string, current: boolean) => {
    const nextArchived = !current
    if (!db || !user) {
      const now = Date.now()
      const updated = prayers.map((p) =>
        p.id === id
          ? {
              ...p,
              archived: nextArchived,
              archivedAt: nextArchived ? now : null,
              updatedAt: now,
            }
          : p,
      )
      setPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    await updateDoc(doc(db, 'users', user.uid, 'prayers', id), {
      archived: nextArchived,
      archivedAt: nextArchived ? serverTimestamp() : null,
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

  return {
    prayers,
    loading,
    addPrayer,
    updatePrayer,
    toggleArchived,
    deletePrayer,
  }
}

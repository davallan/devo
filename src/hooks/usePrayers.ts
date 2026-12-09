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
  answered: boolean
  answeredAt: number | null
  createdAt: number
  updatedAt: number
}

const LOCAL_KEY = 'devo:local_prayers'

function loadLocalPrayers(): PrayerItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return []
    return JSON.parse(raw) as PrayerItem[]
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
            answered: Boolean(data.answered),
            answeredAt: data.answeredAt ? toMillis(data.answeredAt) : null,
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
        answered: false,
        answeredAt: null,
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
      answered: false,
      answeredAt: null,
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

  const toggleAnswered = async (id: string, current: boolean) => {
    const nextAnswered = !current
    if (!db || !user) {
      const now = Date.now()
      const updated = prayers.map((p) =>
        p.id === id
          ? {
              ...p,
              answered: nextAnswered,
              answeredAt: nextAnswered ? now : null,
              updatedAt: now,
            }
          : p,
      )
      setPrayers(updated)
      saveLocalPrayers(updated)
      return
    }

    await updateDoc(doc(db, 'users', user.uid, 'prayers', id), {
      answered: nextAnswered,
      answeredAt: nextAnswered ? serverTimestamp() : null,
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
    toggleAnswered,
    deletePrayer,
  }
}

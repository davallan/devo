import { useCallback, useEffect, useState } from 'react'
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { getTodayDateKey, isValidDateKey, shiftDateKey } from '@/lib/date'
import { db } from '@/lib/firebase'

export interface BibleHistoryVisit {
  bookId: string
  bookName: string
  chapter: number
  visitedAt: number
}

export interface BibleHistoryDay {
  dateKey: string
  visits: BibleHistoryVisit[]
}

const LOCAL_STORAGE_KEY = 'devo:bible_history:v1'
const LOCAL_UPDATED_EVENT = 'devo:bible-history-updated'
const HISTORY_LOOKBACK_DAYS = 365

function normalizeVisits(raw: unknown): BibleHistoryVisit[] {
  if (!Array.isArray(raw)) return []
  const out: BibleHistoryVisit[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Partial<BibleHistoryVisit>
    if (
      typeof rec.bookId === 'string' &&
      typeof rec.bookName === 'string' &&
      typeof rec.chapter === 'number' &&
      Number.isInteger(rec.chapter) &&
      rec.chapter >= 1
    ) {
      out.push({
        bookId: rec.bookId,
        bookName: rec.bookName,
        chapter: rec.chapter,
        visitedAt: typeof rec.visitedAt === 'number' ? rec.visitedAt : Date.now(),
      })
    }
  }
  return out.sort((a, b) => b.visitedAt - a.visitedAt)
}

function loadLocalHistory(): Record<string, BibleHistoryVisit[]> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Record<string, BibleHistoryVisit[]> = {}
    for (const [dateKey, visits] of Object.entries(parsed)) {
      if (!isValidDateKey(dateKey)) continue
      const normalized = normalizeVisits(visits)
      if (normalized.length > 0) {
        out[dateKey] = normalized
      }
    }
    return out
  } catch {
    return {}
  }
}

function saveLocalHistory(map: Record<string, BibleHistoryVisit[]>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map))
    window.dispatchEvent(new CustomEvent(LOCAL_UPDATED_EVENT))
  } catch {
    // Ignore storage quota errors
  }
}

function upsertVisit(
  existing: BibleHistoryVisit[],
  visit: BibleHistoryVisit,
): BibleHistoryVisit[] {
  const filtered = existing.filter(
    (item) => !(item.bookId === visit.bookId && item.chapter === visit.chapter),
  )
  return [visit, ...filtered]
}

/** Records visited Bible Reader chapters per day in Firestore (or localStorage). */
export function useRecordBibleVisit() {
  const { user } = useAuth()

  return useCallback(
    async (bookId: string, bookName: string, chapter: number) => {
      if (!bookId || !bookName || !Number.isInteger(chapter) || chapter < 1) return

      const dateKey = getTodayDateKey()
      const visit: BibleHistoryVisit = {
        bookId,
        bookName,
        chapter,
        visitedAt: Date.now(),
      }

      if (!db) {
        const local = loadLocalHistory()
        const nextVisits = upsertVisit(local[dateKey] ?? [], visit)
        saveLocalHistory({ ...local, [dateKey]: nextVisits })
        return
      }

      if (!user) return

      try {
        const dayRef = doc(db, 'users', user.uid, 'bibleHistory', dateKey)
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(dayRef)
          const existing = snap.exists() ? normalizeVisits(snap.data().visits) : []
          const nextVisits = upsertVisit(existing, visit)
          tx.set(
            dayRef,
            {
              dateKey,
              visits: nextVisits,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          )
        })
      } catch (err) {
        console.error('Failed to record Bible history visit:', err)
      }
    },
    [user],
  )
}

function readLocalDays(cutoffDateKey: string): BibleHistoryDay[] {
  const map = loadLocalHistory()
  return Object.entries(map)
    .filter(([dateKey]) => isValidDateKey(dateKey) && dateKey >= cutoffDateKey)
    .map(([dateKey, visits]) => ({ dateKey, visits }))
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
}

/** Queries the past year of visited Bible passages, grouped by day (most recent first). */
export function useBibleHistoryList() {
  const { user } = useAuth()
  const isLocalOnly = !db
  const todayKey = useTodayDateKey()
  const cutoffDateKey = shiftDateKey(todayKey, -HISTORY_LOOKBACK_DAYS)

  const [localDays, setLocalDays] = useState<BibleHistoryDay[]>(() =>
    isLocalOnly ? readLocalDays(cutoffDateKey) : [],
  )

  useEffect(() => {
    if (!isLocalOnly) return
    const refresh = () => setLocalDays(readLocalDays(cutoffDateKey))
    const rafId = window.requestAnimationFrame(refresh)
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STORAGE_KEY || e.key === null) {
        refresh()
      }
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(LOCAL_UPDATED_EVENT, refresh)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(LOCAL_UPDATED_EVENT, refresh)
    }
  }, [isLocalOnly, cutoffDateKey])

  const [remoteState, setRemoteState] = useState<{
    uid: string
    days: BibleHistoryDay[]
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!db || !user) return

    const uid = user.uid
    const q = query(
      collection(db, 'users', uid, 'bibleHistory'),
      where('dateKey', '>=', cutoffDateKey),
      orderBy('dateKey', 'desc'),
    )

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const days: BibleHistoryDay[] = []
        for (const d of snapshot.docs) {
          const data = d.data()
          const dateKey = String(data.dateKey ?? d.id)
          if (!isValidDateKey(dateKey)) continue
          const visits = normalizeVisits(data.visits)
          if (visits.length > 0) {
            days.push({ dateKey, visits })
          }
        }
        days.sort((a, b) => b.dateKey.localeCompare(a.dateKey))
        setRemoteState({ uid, days, error: null })
      },
      (err) => {
        console.error('Failed to load Bible history:', err)
        setRemoteState((prev) => ({
          uid,
          days: prev?.uid === uid ? prev.days : [],
          error: 'Could not load reading history. Check your connection and try again.',
        }))
      },
    )

    return unsub
  }, [user, cutoffDateKey])

  const days = isLocalOnly
    ? localDays
    : user && remoteState?.uid === user.uid
      ? remoteState.days
      : []
  const loading = Boolean(db && user) && remoteState?.uid !== user?.uid
  const error = !isLocalOnly && user && remoteState?.uid === user.uid ? remoteState.error : null

  return { days, loading, error }
}

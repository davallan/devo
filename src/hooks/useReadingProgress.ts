import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import type { ReadingPlan } from '@/data/readingPlan'
import { db } from '@/lib/firebase'

const PROGRESS_KEY_PREFIX = 'devo:reading_progress:'
const PLAN_KEY = 'devo:reading_plan'

export function useReadingProgress(dateKey: string) {
  const { user } = useAuth()
  const [completedIds, setCompletedIds] = useState<string[]>([])
  const [planId, setPlanIdState] = useState<ReadingPlan['id']>(() => {
    if (typeof window === 'undefined') return 'bible-year'
    const saved = window.localStorage.getItem(PLAN_KEY)
    return saved === 'nt-psalms' ? 'nt-psalms' : 'bible-year'
  })

  useEffect(() => {
    if (!db || !user) {
      try {
        const raw = window.localStorage.getItem(`${PROGRESS_KEY_PREFIX}${dateKey}`)
        setCompletedIds(raw ? (JSON.parse(raw) as string[]) : [])
      } catch {
        setCompletedIds([])
      }
      return
    }

    const ref = doc(db, 'users', user.uid, 'readingProgress', dateKey)
    const unsub = onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const data = snap.data()
        setCompletedIds(Array.isArray(data.completedPassages) ? (data.completedPassages as string[]) : [])
      } else {
        setCompletedIds([])
      }
    })
    return unsub
  }, [user, dateKey])

  useEffect(() => {
    if (!db || !user) return
    const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences')
    const unsub = onSnapshot(prefRef, (snap) => {
      if (snap.exists()) {
        const savedPlan = snap.data().planId
        if (savedPlan === 'bible-year' || savedPlan === 'nt-psalms') {
          setPlanIdState(savedPlan)
          window.localStorage.setItem(PLAN_KEY, savedPlan)
        }
      }
    })
    return unsub
  }, [user])

  const togglePassage = async (passageId: string) => {
    const next = completedIds.includes(passageId)
      ? completedIds.filter((id) => id !== passageId)
      : [...completedIds, passageId]

    setCompletedIds(next)

    if (!db || !user) {
      try {
        window.localStorage.setItem(`${PROGRESS_KEY_PREFIX}${dateKey}`, JSON.stringify(next))
      } catch {
        // Ignore storage quota errors
      }
      return
    }

    await setDoc(
      doc(db, 'users', user.uid, 'readingProgress', dateKey),
      {
        completedPassages: next,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  }

  const setPlanId = async (nextPlan: ReadingPlan['id']) => {
    setPlanIdState(nextPlan)
    window.localStorage.setItem(PLAN_KEY, nextPlan)

    if (db && user) {
      await setDoc(
        doc(db, 'users', user.uid, 'settings', 'preferences'),
        {
          planId: nextPlan,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    }
  }

  return {
    completedIds,
    togglePassage,
    planId,
    setPlanId,
  }
}

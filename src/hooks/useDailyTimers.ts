import { useCallback, useEffect, useRef, useState } from 'react'
import { play } from '@foleyjs/core'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateKey } from '@/data/readingPlan'
import { db } from '@/lib/firebase'

export type TimerTab = 'read' | 'pray' | 'reflect'

export interface DailyTimers {
  read: number
  pray: number
  reflect: number
}

export const DEFAULT_TIMER_GOAL_MINUTES = 5
export const TIMER_GOAL_OPTIONS = [5, 10, 15, 20] as const

const EMPTY_TIMERS: DailyTimers = { read: 0, pray: 0, reflect: 0 }
const STORAGE_PREFIX = 'devo:daily_timers:'
const GOAL_MINUTES_KEY = 'devo:timer_goal_minutes'

function clampGoalMinutes(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : Number(val)
  if (!Number.isFinite(n)) return DEFAULT_TIMER_GOAL_MINUTES
  if (TIMER_GOAL_OPTIONS.includes(n as (typeof TIMER_GOAL_OPTIONS)[number])) return n
  return DEFAULT_TIMER_GOAL_MINUTES
}

function loadLocalGoalMinutes(): number {
  if (typeof window === 'undefined') return DEFAULT_TIMER_GOAL_MINUTES
  try {
    const raw = window.localStorage.getItem(GOAL_MINUTES_KEY)
    return raw ? clampGoalMinutes(Number(raw)) : DEFAULT_TIMER_GOAL_MINUTES
  } catch {
    return DEFAULT_TIMER_GOAL_MINUTES
  }
}

function loadLocalTimers(dateKey: string): DailyTimers {
  if (typeof window === 'undefined') return EMPTY_TIMERS
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${dateKey}`)
    if (!raw) return EMPTY_TIMERS
    const parsed = JSON.parse(raw) as Partial<DailyTimers>
    return {
      read: typeof parsed.read === 'number' ? parsed.read : 0,
      pray: typeof parsed.pray === 'number' ? parsed.pray : 0,
      reflect: typeof parsed.reflect === 'number' ? parsed.reflect : 0,
    }
  } catch {
    return EMPTY_TIMERS
  }
}

function saveLocalTimers(dateKey: string, timers: DailyTimers) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${dateKey}`, JSON.stringify(timers))
  } catch {
    // Ignore storage quota errors
  }
}

export function useDailyTimers(activeTab: TimerTab, enabled: boolean) {
  const { user } = useAuth()
  const [dateKey, setDateKey] = useState(() => formatDateKey(new Date()))
  const [timers, setTimers] = useState<DailyTimers>(() => loadLocalTimers(formatDateKey(new Date())))
  const [timerGoalMinutes, setTimerGoalMinutesState] = useState<number>(loadLocalGoalMinutes)
  const timersRef = useRef(timers)
  timersRef.current = timers

  const syncToFirestore = useCallback(
    async (targetDateKey: string, nextTimers: DailyTimers) => {
      if (!db || !user) return
      try {
        await setDoc(
          doc(db, 'users', user.uid, 'dailyTimers', targetDateKey),
          {
            ...nextTimers,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        )
      } catch {
        // Ignore transient offline sync errors
      }
    },
    [user],
  )

  // Load local/remote timers when dateKey or user changes
  useEffect(() => {
    setTimers(loadLocalTimers(dateKey))
    if (!db || !user) return

    const ref = doc(db, 'users', user.uid, 'dailyTimers', dateKey)
    const unsub = onSnapshot(ref, (snap) => {
      if (!snap.exists()) return
      const data = snap.data()
      setTimers((prev) => {
        const merged: DailyTimers = {
          read: Math.max(prev.read, typeof data.read === 'number' ? data.read : 0),
          pray: Math.max(prev.pray, typeof data.pray === 'number' ? data.pray : 0),
          reflect: Math.max(prev.reflect, typeof data.reflect === 'number' ? data.reflect : 0),
        }
        saveLocalTimers(dateKey, merged)
        return merged
      })
    })
    return unsub
  }, [user, dateKey])

  // Sync timer goal preference from Firestore
  useEffect(() => {
    if (!db || !user) return
    const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences')
    const unsub = onSnapshot(prefRef, (snap) => {
      if (!snap.exists()) return
      const remoteGoal = snap.data().timerGoalMinutes
      if (typeof remoteGoal === 'number') {
        const clamped = clampGoalMinutes(remoteGoal)
        setTimerGoalMinutesState(clamped)
        try {
          window.localStorage.setItem(GOAL_MINUTES_KEY, String(clamped))
        } catch {
          // Ignore storage quota errors
        }
      }
    })
    return unsub
  }, [user])

  // Tick active tab timer every second while page is visible
  useEffect(() => {
    if (!enabled) return

    let ticksSinceSync = 0
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return

      const todayKey = formatDateKey(new Date())
      if (todayKey !== dateKey) {
        setDateKey(todayKey)
        return
      }

      const prevVal = timersRef.current[activeTab]
      const nextVal = prevVal + 1
      const goalSeconds = timerGoalMinutes * 60

      if (prevVal < goalSeconds && nextVal >= goalSeconds) {
        try {
          play('chime', { volume: 0.4 })
        } catch {
          // Ignore audio playback errors if blocked by browser autoplay policy
        }
      }

      setTimers((prev) => {
        const next: DailyTimers = {
          ...prev,
          [activeTab]: prev[activeTab] + 1,
        }
        saveLocalTimers(todayKey, next)
        return next
      })

      ticksSinceSync += 1
      if (ticksSinceSync >= 15) {
        ticksSinceSync = 0
        void syncToFirestore(todayKey, {
          ...timersRef.current,
          [activeTab]: timersRef.current[activeTab] + 1,
        })
      }
    }, 1000)

    return () => {
      window.clearInterval(interval)
      void syncToFirestore(dateKey, timersRef.current)
    }
  }, [activeTab, dateKey, enabled, syncToFirestore, timerGoalMinutes])

  const resetTodayTimers = async () => {
    const todayKey = formatDateKey(new Date())
    setDateKey(todayKey)
    setTimers(EMPTY_TIMERS)
    saveLocalTimers(todayKey, EMPTY_TIMERS)
    if (db && user) {
      await setDoc(doc(db, 'users', user.uid, 'dailyTimers', todayKey), {
        ...EMPTY_TIMERS,
        updatedAt: serverTimestamp(),
      })
    }
  }

  const setTimerGoalMinutes = async (minutes: number) => {
    const clamped = clampGoalMinutes(minutes)
    setTimerGoalMinutesState(clamped)
    try {
      window.localStorage.setItem(GOAL_MINUTES_KEY, String(clamped))
    } catch {
      // Ignore storage quota errors
    }
    if (db && user) {
      await setDoc(
        doc(db, 'users', user.uid, 'settings', 'preferences'),
        {
          timerGoalMinutes: clamped,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    }
  }

  return {
    timers,
    timerGoalMinutes,
    setTimerGoalMinutes,
    goalSeconds: timerGoalMinutes * 60,
    resetTodayTimers,
  }
}

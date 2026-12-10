import React, { useCallback, useEffect, useRef, useState } from 'react'
import { play } from '@foleyjs/core'
import { useRouterState } from '@tanstack/react-router'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { TimersContext, type DailyTimers, type TimerTab } from '@/contexts/timers-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { getTodayDateKey } from '@/lib/date'
import { db } from '@/lib/firebase'

const EMPTY_TIMERS: DailyTimers = { read: 0, pray: 0, reflect: 0 }
const STORAGE_PREFIX = 'devo:daily_timers:'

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

function saveLocalTimers(dateKey: string, timers: DailyTimers): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${dateKey}`, JSON.stringify(timers))
  } catch {
    // Ignore storage quota errors
  }
}

function resolveTimerTab(pathname: string): TimerTab | null {
  if (pathname === '/read' || pathname.startsWith('/read/')) return 'read'
  if (pathname === '/reflect' || pathname.startsWith('/reflect/')) return 'reflect'
  if (pathname === '/pray' || pathname.startsWith('/pray/')) return 'pray'
  return null
}

export function TimersProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, isFirebaseConfigured } = useAuth()
  const { timerGoalMinutes, goalSeconds } = usePreferences()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const dateKey = useTodayDateKey()

  const activeTimerTab = resolveTimerTab(pathname)
  const isTimerActive =
    activeTimerTab !== null && !authLoading && (!isFirebaseConfigured || Boolean(user))

  const scopeKey = `${user?.uid ?? 'local'}:${dateKey}`
  const [timerState, setTimerState] = useState<{ scopeKey: string; values: DailyTimers }>(() => ({
    scopeKey,
    values: loadLocalTimers(dateKey),
  }))

  const timers = timerState.scopeKey === scopeKey ? timerState.values : loadLocalTimers(dateKey)
  const timersRef = useRef(timers)

  useEffect(() => {
    timersRef.current = timers
  }, [timers])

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

  // Sync today's timers with Firestore
  useEffect(() => {
    if (!db || !user) return

    const ref = doc(db, 'users', user.uid, 'dailyTimers', dateKey)
    const unsub = onSnapshot(ref, (snap) => {
      if (!snap.exists()) return
      const data = snap.data()
      setTimerState((prev) => {
        const base = prev.scopeKey === scopeKey ? prev.values : loadLocalTimers(dateKey)
        const merged: DailyTimers = {
          read: Math.max(base.read, typeof data.read === 'number' ? data.read : 0),
          pray: Math.max(base.pray, typeof data.pray === 'number' ? data.pray : 0),
          reflect: Math.max(base.reflect, typeof data.reflect === 'number' ? data.reflect : 0),
        }
        saveLocalTimers(dateKey, merged)
        return { scopeKey, values: merged }
      })
    })
    return unsub
  }, [user, dateKey, scopeKey])

  // Tick active tab timer every second while page is visible
  useEffect(() => {
    if (!isTimerActive || !activeTimerTab) return

    let ticksSinceSync = 0
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return

      const currentTodayKey = getTodayDateKey()
      if (currentTodayKey !== dateKey) return

      const prevVal = timersRef.current[activeTimerTab]
      const targetSeconds = timerGoalMinutes * 60
      if (prevVal >= targetSeconds) return

      const nextVal = Math.min(targetSeconds, prevVal + 1)
      const reachedGoal = prevVal < targetSeconds && nextVal >= targetSeconds

      if (reachedGoal) {
        try {
          play('chime', { volume: 0.4 })
        } catch {
          // Ignore audio playback errors if blocked by browser autoplay policy
        }
      }

      const nextTimers: DailyTimers = {
        ...timersRef.current,
        [activeTimerTab]: nextVal,
      }
      timersRef.current = nextTimers
      saveLocalTimers(dateKey, nextTimers)
      setTimerState({ scopeKey, values: nextTimers })

      ticksSinceSync += 1
      if (reachedGoal || ticksSinceSync >= 15) {
        ticksSinceSync = 0
        void syncToFirestore(dateKey, nextTimers)
      }
    }, 1000)

    return () => {
      window.clearInterval(interval)
      void syncToFirestore(dateKey, timersRef.current)
    }
  }, [activeTimerTab, dateKey, isTimerActive, scopeKey, syncToFirestore, timerGoalMinutes])

  const resetTodayTimers = async () => {
    const todayKey = getTodayDateKey()
    const resetScopeKey = `${user?.uid ?? 'local'}:${todayKey}`
    timersRef.current = EMPTY_TIMERS
    setTimerState({ scopeKey: resetScopeKey, values: EMPTY_TIMERS })
    saveLocalTimers(todayKey, EMPTY_TIMERS)
    if (db && user) {
      await setDoc(doc(db, 'users', user.uid, 'dailyTimers', todayKey), {
        ...EMPTY_TIMERS,
        updatedAt: serverTimestamp(),
      })
    }
  }

  return (
    <TimersContext.Provider
      value={{
        timers,
        activeTimerTab,
        isTimerActive,
        goalSeconds,
        resetTodayTimers,
      }}
    >
      {children}
    </TimersContext.Provider>
  )
}

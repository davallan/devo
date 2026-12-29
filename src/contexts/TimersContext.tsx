import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { play } from '@foleyjs/core'
import { useRouterState } from '@tanstack/react-router'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useAuth } from '@/contexts/auth-context'
import { usePreferences } from '@/contexts/preferences-context'
import { TimersContext, type DailyTimers, type TimerTab } from '@/contexts/timers-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { useWakeLock } from '@/hooks/useWakeLock'
import { getTodayDateKey } from '@/lib/date'
import { db } from '@/lib/firebase'
import { awaitFirestoreWrite } from '@/lib/firestore'

const EMPTY_TIMERS: DailyTimers = { read: 0, pray: 0, reflect: 0 }
const STORAGE_PREFIX = 'devo:daily_timers:'

interface StoredTimersRecord extends DailyTimers {
  resetAt: number
}

const EMPTY_RECORD: StoredTimersRecord = { ...EMPTY_TIMERS, resetAt: 0 }

function timerStorageKey(uid: string, dateKey: string): string {
  return `${STORAGE_PREFIX}${uid}:${dateKey}`
}

function loadLocalTimers(uid: string, dateKey: string): StoredTimersRecord {
  if (typeof window === 'undefined') return EMPTY_RECORD
  try {
    const raw = window.localStorage.getItem(timerStorageKey(uid, dateKey))
    if (!raw) return EMPTY_RECORD
    const parsed = JSON.parse(raw) as Partial<StoredTimersRecord>
    return {
      read: typeof parsed.read === 'number' && Number.isFinite(parsed.read) ? parsed.read : 0,
      pray: typeof parsed.pray === 'number' && Number.isFinite(parsed.pray) ? parsed.pray : 0,
      reflect:
        typeof parsed.reflect === 'number' && Number.isFinite(parsed.reflect) ? parsed.reflect : 0,
      resetAt:
        typeof parsed.resetAt === 'number' && Number.isFinite(parsed.resetAt) ? parsed.resetAt : 0,
    }
  } catch {
    return EMPTY_RECORD
  }
}

function saveLocalTimers(uid: string, dateKey: string, record: StoredTimersRecord): void {
  if (typeof window === 'undefined') return
  try {
    const activeKey = timerStorageKey(uid, dateKey)
    window.localStorage.setItem(activeKey, JSON.stringify(record))

    // Prune stale prior-day local timer entries for this user
    const userPrefix = `${STORAGE_PREFIX}${uid}:`
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(userPrefix) && key !== activeKey) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage quota errors
  }
}

function resolveTimerTab(pathname: string): TimerTab | null {
  if (
    pathname === '/read' ||
    pathname.startsWith('/read/') ||
    pathname === '/bible' ||
    pathname.startsWith('/bible/')
  ) {
    return 'read'
  }
  if (pathname === '/reflect' || pathname.startsWith('/reflect/')) return 'reflect'
  if (pathname === '/pray' || pathname.startsWith('/pray/')) return 'pray'
  return null
}

export function TimersProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, isFirebaseConfigured } = useAuth()
  const { goalSeconds, preferencesLoaded, onboardingCompleted } = usePreferences()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const dateKey = useTodayDateKey()

  const uid = user?.uid ?? 'local'
  const activeTimerTab = resolveTimerTab(pathname)
  const isTimerActive =
    activeTimerTab !== null &&
    !authLoading &&
    preferencesLoaded &&
    onboardingCompleted &&
    (!isFirebaseConfigured || Boolean(user))

  const scopeKey = `${uid}:${dateKey}`
  const [timerState, setTimerState] = useState<{ scopeKey: string; record: StoredTimersRecord }>(
    () => ({
      scopeKey,
      record: loadLocalTimers(uid, dateKey),
    }),
  )

  const record = timerState.scopeKey === scopeKey ? timerState.record : loadLocalTimers(uid, dateKey)
  const timers: DailyTimers = useMemo(
    () => ({ read: record.read, pray: record.pray, reflect: record.reflect }),
    [record.read, record.pray, record.reflect],
  )
  const recordRef = useRef<{ scopeKey: string; record: StoredTimersRecord }>({ scopeKey, record })
  const remoteSyncedScopeRef = useRef<string | null>(null)

  useEffect(() => {
    recordRef.current = { scopeKey, record }
  }, [scopeKey, record])

  useEffect(() => {
    const handleSignedOut = () => {
      remoteSyncedScopeRef.current = null
      const localScopeKey = `local:${getTodayDateKey()}`
      recordRef.current = { scopeKey: localScopeKey, record: EMPTY_RECORD }
      setTimerState({ scopeKey: localScopeKey, record: EMPTY_RECORD })
    }
    window.addEventListener('devo:signed-out', handleSignedOut)
    return () => window.removeEventListener('devo:signed-out', handleSignedOut)
  }, [])

  const syncToFirestore = useCallback(
    async (targetDateKey: string, nextRecord: StoredTimersRecord) => {
      if (!db || !user) return
      try {
        await setDoc(
          doc(db, 'users', user.uid, 'dailyTimers', targetDateKey),
          {
            read: nextRecord.read,
            pray: nextRecord.pray,
            reflect: nextRecord.reflect,
            resetAt: nextRecord.resetAt,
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

  // Sync today's timers with Firestore, honoring resetAt timestamps across tabs/devices
  useEffect(() => {
    if (!db || !user) return

    const ref = doc(db, 'users', user.uid, 'dailyTimers', dateKey)
    const unsub = onSnapshot(
      ref,
      (snap) => {
        const currentLocal =
          recordRef.current.scopeKey === scopeKey
            ? recordRef.current.record
            : loadLocalTimers(user.uid, dateKey)

        if (snap.exists() || !snap.metadata.fromCache) {
          remoteSyncedScopeRef.current = scopeKey
        }
        if (!snap.exists()) {
          if (
            !snap.metadata.fromCache &&
            (currentLocal.read > 0 ||
              currentLocal.pray > 0 ||
              currentLocal.reflect > 0 ||
              currentLocal.resetAt > 0)
          ) {
            void syncToFirestore(dateKey, currentLocal)
          }
          return
        }
        const data = snap.data()
        const remoteRead = typeof data.read === 'number' ? data.read : 0
        const remotePray = typeof data.pray === 'number' ? data.pray : 0
        const remoteReflect = typeof data.reflect === 'number' ? data.reflect : 0
        const remoteResetAt = typeof data.resetAt === 'number' ? data.resetAt : 0

        const base =
          currentLocal.resetAt > 0 ||
          currentLocal.read > 0 ||
          currentLocal.pray > 0 ||
          currentLocal.reflect > 0
            ? currentLocal
            : loadLocalTimers(user.uid, dateKey)

        let merged: StoredTimersRecord
        if (remoteResetAt > base.resetAt) {
          merged = {
            read: remoteRead,
            pray: remotePray,
            reflect: remoteReflect,
            resetAt: remoteResetAt,
          }
        } else if (base.resetAt > remoteResetAt) {
          merged = base
        } else {
          merged = {
            read: Math.max(base.read, remoteRead),
            pray: Math.max(base.pray, remotePray),
            reflect: Math.max(base.reflect, remoteReflect),
            resetAt: base.resetAt,
          }
        }

        recordRef.current = { scopeKey, record: merged }
        saveLocalTimers(user.uid, dateKey, merged)
        setTimerState({ scopeKey, record: merged })

        if (
          merged.read !== remoteRead ||
          merged.pray !== remotePray ||
          merged.reflect !== remoteReflect ||
          merged.resetAt !== remoteResetAt
        ) {
          void syncToFirestore(dateKey, merged)
        }
      },
      (err) => {
        console.error('Failed to sync daily timers:', err)
      },
    )
    return () => {
      unsub()
      if (remoteSyncedScopeRef.current === scopeKey) {
        remoteSyncedScopeRef.current = null
      }
    }
  }, [user, dateKey, scopeKey, syncToFirestore])

  // Tick active tab timer every second while page is visible
  useEffect(() => {
    if (!isTimerActive || !activeTimerTab) return

    let ticksSinceSync = 0
    const flushPendingTicks = () => {
      if (
        ticksSinceSync > 0 &&
        remoteSyncedScopeRef.current === scopeKey &&
        recordRef.current.scopeKey === scopeKey
      ) {
        ticksSinceSync = 0
        void syncToFirestore(dateKey, recordRef.current.record)
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingTicks()
      }
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return

      const currentTodayKey = getTodayDateKey()
      if (currentTodayKey !== dateKey) return

      const currentRecord =
        recordRef.current.scopeKey === scopeKey
          ? recordRef.current.record
          : loadLocalTimers(uid, dateKey)
      const prevVal = currentRecord[activeTimerTab]
      const targetSeconds = goalSeconds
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

      const nextRecord: StoredTimersRecord = {
        ...currentRecord,
        [activeTimerTab]: nextVal,
      }
      recordRef.current = { scopeKey, record: nextRecord }
      saveLocalTimers(uid, dateKey, nextRecord)
      setTimerState({ scopeKey, record: nextRecord })

      ticksSinceSync += 1
      if ((reachedGoal || ticksSinceSync >= 10) && remoteSyncedScopeRef.current === scopeKey) {
        ticksSinceSync = 0
        void syncToFirestore(dateKey, nextRecord)
      }
    }, 1000)

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', flushPendingTicks)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', flushPendingTicks)
      flushPendingTicks()
    }
  }, [activeTimerTab, dateKey, goalSeconds, isTimerActive, scopeKey, syncToFirestore, uid])

  const isWakeLockNeeded =
    isTimerActive && activeTimerTab !== null && record[activeTimerTab] < goalSeconds

  useWakeLock(isWakeLockNeeded)

  const resetTodayTimers = useCallback(async () => {
    const todayKey = getTodayDateKey()
    const resetUid = user?.uid ?? 'local'
    const resetScopeKey = `${resetUid}:${todayKey}`
    const prevResetAt =
      recordRef.current.scopeKey === resetScopeKey ? recordRef.current.record.resetAt : 0
    const resetRecord: StoredTimersRecord = {
      ...EMPTY_TIMERS,
      resetAt: Math.max(Date.now(), prevResetAt + 1),
    }
    recordRef.current = { scopeKey: resetScopeKey, record: resetRecord }
    setTimerState({ scopeKey: resetScopeKey, record: resetRecord })
    saveLocalTimers(resetUid, todayKey, resetRecord)
    if (db && user) {
      try {
        await awaitFirestoreWrite(
          setDoc(doc(db, 'users', user.uid, 'dailyTimers', todayKey), {
            ...resetRecord,
            updatedAt: serverTimestamp(),
          }),
        )
      } catch (err) {
        console.error('Failed to reset daily timers:', err)
        throw err
      }
    }
  }, [user])

  const value = useMemo(
    () => ({
      timers,
      activeTimerTab,
      isTimerActive,
      goalSeconds,
      resetTodayTimers,
    }),
    [timers, activeTimerTab, isTimerActive, goalSeconds, resetTodayTimers],
  )

  return <TimersContext.Provider value={value}>{children}</TimersContext.Provider>
}

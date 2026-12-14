import { useSyncExternalStore } from 'react'
import { getTodayDateKey } from '@/lib/date'

let currentTodayKey = getTodayDateKey()
const listeners = new Set<() => void>()
let midnightTimeoutId: number | null = null
let activeSubscribers = 0

function syncTodayKey(): void {
  const next = getTodayDateKey()
  if (next !== currentTodayKey) {
    currentTodayKey = next
    for (const listener of listeners) {
      listener()
    }
  }
}

function scheduleNextMidnightTick(): void {
  if (typeof window === 'undefined') return
  if (midnightTimeoutId !== null) {
    window.clearTimeout(midnightTimeoutId)
    midnightTimeoutId = null
  }
  const now = new Date()
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0,
  )
  const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime())
  midnightTimeoutId = window.setTimeout(() => {
    syncTodayKey()
    if (activeSubscribers > 0) {
      scheduleNextMidnightTick()
    }
  }, delayMs)
}

function handleVisibilityOrFocus(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    syncTodayKey()
    scheduleNextMidnightTick()
  }
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  activeSubscribers += 1

  if (activeSubscribers === 1 && typeof window !== 'undefined') {
    syncTodayKey()
    scheduleNextMidnightTick()
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)
    window.addEventListener('focus', handleVisibilityOrFocus)
  }

  return () => {
    listeners.delete(callback)
    activeSubscribers = Math.max(0, activeSubscribers - 1)
    if (activeSubscribers === 0 && typeof window !== 'undefined') {
      if (midnightTimeoutId !== null) {
        window.clearTimeout(midnightTimeoutId)
        midnightTimeoutId = null
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
      window.removeEventListener('focus', handleVisibilityOrFocus)
    }
  }
}

function getSnapshot(): string {
  return currentTodayKey
}

/**
 * Tracks the current local calendar date key (`YYYY-MM-DD`) using a single shared
 * midnight-synced store across all subscribers.
 */
export function useTodayDateKey(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getTodayDateKey)
}

import { useEffect, useState } from 'react'
import { getTodayDateKey } from '@/lib/date'

/**
 * Tracks the current local calendar date key (`YYYY-MM-DD`) and refreshes when
 * the tab becomes visible or the day rolls over at midnight.
 */
export function useTodayDateKey(): string {
  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey())

  useEffect(() => {
    const syncToday = () => {
      const next = getTodayDateKey()
      setTodayKey((prev) => (prev === next ? prev : next))
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncToday()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    const interval = window.setInterval(syncToday, 60_000)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(interval)
    }
  }, [])

  return todayKey
}

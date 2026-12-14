import type React from 'react'
import { useCallback, useMemo, useState } from 'react'
import { ActiveDateContext } from '@/contexts/active-date-context'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { isValidDateKey } from '@/lib/date'

export function ActiveDateProvider({ children }: { children: React.ReactNode }) {
  const todayKey = useTodayDateKey()
  const [selection, setSelection] = useState<{ todayKey: string; dateKey: string }>({
    todayKey,
    dateKey: todayKey,
  })

  const activeDateKey = selection.todayKey === todayKey ? selection.dateKey : todayKey

  const setActiveDateKey = useCallback(
    (nextDateKey: string) => {
      if (!isValidDateKey(nextDateKey)) return
      setSelection({ todayKey, dateKey: nextDateKey })
    },
    [todayKey],
  )

  const value = useMemo(
    () => ({ activeDateKey, setActiveDateKey }),
    [activeDateKey, setActiveDateKey],
  )

  return <ActiveDateContext.Provider value={value}>{children}</ActiveDateContext.Provider>
}

import { createContext, useContext } from 'react'

export interface ActiveDateContextValue {
  activeDateKey: string
  setActiveDateKey: (dateKey: string) => void
}

export const ActiveDateContext = createContext<ActiveDateContextValue | undefined>(undefined)

export function useActiveDate() {
  const ctx = useContext(ActiveDateContext)
  if (!ctx) throw new Error('useActiveDate must be used within an ActiveDateProvider')
  return ctx
}

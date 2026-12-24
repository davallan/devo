import { createContext, useContext } from 'react'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ShowToastOptions {
  message: string
  variant?: 'default' | 'destructive'
  action?: ToastAction
  durationMs?: number
}

export interface ToastItem {
  id: number
  message: string
  variant: 'default' | 'destructive'
  action?: ToastAction
}

export interface ToastContextValue {
  toast: ToastItem | null
  showToast: (options: ShowToastOptions) => void
  dismissToast: (id?: number) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return ctx
}

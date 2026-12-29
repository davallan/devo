import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Check } from 'lucide-react'
import {
  type ShowToastOptions,
  ToastContext,
  type ToastItem,
  useToast,
} from '@/contexts/toast-context'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

const DEFAULT_DURATION_MS = 2600
const ACTION_DURATION_MS = 4800

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null)
  const nextIdRef = useRef(1)
  const timerRef = useRef<number | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const dismissToast = useCallback(
    (id?: number) => {
      setToast((prev) => {
        if (!prev) return null
        if (id !== undefined && prev.id !== id) return prev
        clearTimer()
        return null
      })
    },
    [clearTimer],
  )

  const showToast = useCallback(
    ({ message, variant = 'default', action, durationMs }: ShowToastOptions) => {
      clearTimer()
      const id = nextIdRef.current++
      setToast({ id, message, variant, action })
      const timeout = durationMs ?? (action ? ACTION_DURATION_MS : DEFAULT_DURATION_MS)
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setToast((prev) => (prev?.id === id ? null : prev))
      }, timeout)
    },
    [clearTimer],
  )

  useEffect(() => clearTimer, [clearTimer])

  const value = useMemo(
    () => ({ toast, showToast, dismissToast }),
    [toast, showToast, dismissToast],
  )

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

interface ToasterProps {
  hasFloatingNav?: boolean
}

/** Global floating toast/snackbar rendered above bottom navigation (or top on mobile when a bottom drawer is active). */
export function Toaster({ hasFloatingNav = true }: ToasterProps) {
  const { toast, dismissToast } = useToast()
  const [hasBottomDrawer, setHasBottomDrawer] = useState(false)

  useEffect(() => {
    if (!toast || typeof document === 'undefined') return
    const check = () => {
      setHasBottomDrawer(Boolean(document.body.dataset.verseDrawerOpen))
    }
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-verse-drawer-open'],
    })
    return () => observer.disconnect()
  }, [toast])

  if (!toast || typeof document === 'undefined') return null

  const bottomOffsetClass = hasFloatingNav
    ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'

  return createPortal(
    <div
      role={toast.variant === 'destructive' ? 'alert' : 'status'}
      aria-live={toast.variant === 'destructive' ? 'assertive' : 'polite'}
      className={cn(
        'fixed left-1/2 z-[60] flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-popover/95 px-3.5 py-2 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md sm:top-auto sm:bottom-6',
        toast.variant === 'destructive' ? 'border-destructive/40' : 'border-border/80',
        hasBottomDrawer
          ? 'top-[calc(env(safe-area-inset-top,0px)+0.75rem)]'
          : bottomOffsetClass,
      )}
    >
      {toast.variant === 'destructive' ? (
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
      ) : (
        <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      )}
      <span className="truncate">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            hapticTap()
            const action = toast.action
            dismissToast(toast.id)
            void action?.onClick()
          }}
          className="ml-1 -my-1 inline-flex min-h-8 shrink-0 cursor-pointer items-center rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {toast.action.label}
        </button>
      )}
    </div>,
    document.body,
  )
}

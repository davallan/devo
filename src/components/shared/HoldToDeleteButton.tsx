import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { hapticSuccess, hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface HoldToDeleteButtonProps {
  onConfirm: () => Promise<void> | void
  durationMs?: number
  disabled?: boolean
  iconOnly?: boolean
  label?: string
  holdingLabel?: string
  deletingLabel?: string
  icon?: React.ReactNode
  ariaLabel?: string
  title?: string
  className?: string
}

const DEFAULT_DURATION_MS = 3000
const RING_RADIUS = 14
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function HoldToDeleteButton({
  onConfirm,
  durationMs = DEFAULT_DURATION_MS,
  disabled = false,
  iconOnly = false,
  label = 'Delete',
  holdingLabel = 'Hold to delete',
  deletingLabel = 'Deleting…',
  icon,
  ariaLabel,
  title,
  className,
}: HoldToDeleteButtonProps) {
  const resolvedAriaLabel =
    ariaLabel ?? `Hold for ${Math.max(1, Math.round(durationMs / 1000))} seconds to delete`
  const [holding, setHolding] = useState(false)
  const [progress, setProgress] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [anchorPos, setAnchorPos] = useState<{ left: number; bottom: number } | null>(null)

  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const startTimeRef = useRef<number | null>(null)
  const completedRef = useRef(false)
  const disabledRef = useRef(disabled)

  useEffect(() => {
    disabledRef.current = disabled
  }, [disabled])

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    startTimeRef.current = null
    setHolding(false)
    setProgress(0)
    setAnchorPos(null)
  }, [])

  useEffect(() => {
    if (disabled) {
      const id = window.requestAnimationFrame(() => cancelHold())
      return () => window.cancelAnimationFrame(id)
    }
  }, [disabled, cancelHold])

  useEffect(() => {
    if (!holding) return
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        cancelHold()
      }
    }
    window.addEventListener('blur', cancelHold)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('blur', cancelHold)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [holding, cancelHold])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  const startHold = () => {
    if (disabled || deleting || holding) return
    completedRef.current = false
    startTimeRef.current = performance.now()

    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) {
      setAnchorPos({
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 236)),
        bottom: window.innerHeight - rect.top + 10,
      })
    }

    setHolding(true)
    setProgress(0)
    hapticTap()

    const tick = (now: number) => {
      if (startTimeRef.current === null || disabledRef.current) {
        cancelHold()
        return
      }
      const elapsed = now - startTimeRef.current
      const nextProgress = Math.min(1, elapsed / durationMs)
      setProgress(nextProgress)

      if (nextProgress >= 1) {
        if (completedRef.current) return
        completedRef.current = true
        cancelHold()
        hapticSuccess()
        setDeleting(true)
        void (async () => {
          try {
            await onConfirm()
          } catch (err) {
            console.error('Delete confirmation failed:', err)
          } finally {
            setDeleting(false)
          }
        })()
        return
      }

      rafRef.current = window.requestAnimationFrame(tick)
    }

    rafRef.current = window.requestAnimationFrame(tick)
  }

  const remainingSeconds = Math.max(1, Math.ceil(((1 - progress) * durationMs) / 1000))
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress)

  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant={iconOnly ? 'ghost' : 'outline'}
        size={iconOnly ? 'icon' : 'sm'}
        disabled={disabled || deleting}
        aria-label={resolvedAriaLabel}
        title={title}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          startHold()
        }}
        onClick={(e) => {
          e.stopPropagation()
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
          cancelHold()
        }}
        onPointerCancel={cancelHold}
        onLostPointerCapture={cancelHold}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            if (!e.repeat) {
              startHold()
            }
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            cancelHold()
          }
        }}
        onBlur={cancelHold}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          'relative overflow-hidden select-none touch-none',
          iconOnly
            ? 'h-9 w-9 text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive sm:h-8 sm:w-8'
            : 'border-destructive/35 text-destructive hover:bg-destructive/10 hover:text-destructive',
          holding && (iconOnly ? 'text-destructive ring-1 ring-destructive/50' : 'border-destructive'),
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-destructive/20"
          style={{
            transform: `scaleX(${progress})`,
            transformOrigin: 'left',
          }}
        />
        <span className="relative z-10 inline-flex items-center gap-1.5">
          {deleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            icon ?? <Trash2 className="h-3.5 w-3.5" />
          )}
          {!iconOnly && <span>{deleting ? deletingLabel : label}</span>}
        </span>
      </Button>

      {holding &&
        anchorPos &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            style={{
              left: `${anchorPos.left}px`,
              bottom: `${anchorPos.bottom}px`,
            }}
            className="pointer-events-none fixed z-[60]"
          >
            <div className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-popover/95 px-4 py-2.5 text-popover-foreground shadow-xl backdrop-blur-md">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                <svg className="h-9 w-9 -rotate-90 text-destructive" viewBox="0 0 36 36" aria-hidden="true">
                  <circle
                    cx="18"
                    cy="18"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    className="opacity-20"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                  />
                </svg>
                <span className="absolute text-xs font-semibold tabular-nums text-destructive">
                  {remainingSeconds}
                </span>
              </div>
              <div className="whitespace-nowrap">
                <p className="text-sm font-medium leading-tight">{holdingLabel}</p>
                <p className="text-xs text-muted-foreground">
                  Keep holding for {remainingSeconds}s…
                </p>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

import { Loader2 } from 'lucide-react'
import { DEFAULT_LOADING_DELAY_MS, useDelayedBoolean } from '@/hooks/useDelayedBoolean'
import { cn } from '@/lib/utils'

interface LoadingSpinnerProps {
  label?: string
  fullScreen?: boolean
  delayMs?: number
  className?: string
}

export function LoadingSpinner({
  label,
  fullScreen = false,
  delayMs = DEFAULT_LOADING_DELAY_MS,
  className,
}: LoadingSpinnerProps) {
  const showSpinner = useDelayedBoolean(true, delayMs)

  return (
    <div
      role="status"
      aria-hidden={!showSpinner}
      className={cn(
        'flex flex-col items-center justify-center text-muted-foreground transition-opacity duration-200',
        fullScreen ? 'min-h-dvh' : 'py-12',
        showSpinner ? 'opacity-100' : 'opacity-0',
        className,
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      {label ? <p className="mt-3 text-sm">{label}</p> : <span className="sr-only">Loading…</span>}
    </div>
  )
}

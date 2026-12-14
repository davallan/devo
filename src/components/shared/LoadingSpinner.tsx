import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface LoadingSpinnerProps {
  label?: string
  fullScreen?: boolean
  className?: string
}

export function LoadingSpinner({ label, fullScreen = false, className }: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center justify-center text-muted-foreground',
        fullScreen ? 'min-h-dvh' : 'py-12',
        className,
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      {label ? <p className="mt-3 text-sm">{label}</p> : <span className="sr-only">Loading…</span>}
    </div>
  )
}

import { cn } from '@/lib/utils'

interface AmbientGradientBackdropProps {
  variant?: 'app' | 'overlay'
  paused?: boolean
  className?: string
}

/**
 * Subtle, slow-morphing globular gradient layer using the active theme's CSS variables.
 * Place inside a `relative isolate` container with `bg-background` when using `-z-10`.
 */
export function AmbientGradientBackdrop({
  variant = 'app',
  paused = false,
  className,
}: AmbientGradientBackdropProps) {
  const isOverlay = variant === 'overlay'

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-0 overflow-hidden transition-opacity duration-1000',
        isOverlay
          ? 'absolute blur-[72px] sm:blur-[96px]'
          : 'fixed -z-10 blur-[80px] sm:blur-[110px]',
        paused && 'ambient-blobs-paused',
        isOverlay
          ? paused
            ? 'opacity-45 dark:opacity-35'
            : 'opacity-80 dark:opacity-60'
          : 'opacity-50 dark:opacity-35',
        className,
      )}
    >
      <div className="ambient-blob ambient-blob-1 -top-[12%] -left-[10%] h-[58vmax] w-[58vmax] max-h-[560px] max-w-[560px]" />
      <div className="ambient-blob ambient-blob-2 -right-[14%] top-[18%] h-[52vmax] w-[52vmax] max-h-[520px] max-w-[520px]" />
      <div className="ambient-blob ambient-blob-3 -bottom-[16%] left-[12%] h-[60vmax] w-[60vmax] max-h-[580px] max-w-[580px]" />
      <div className="ambient-blob ambient-blob-4 left-[28%] top-[32%] h-[42vmax] w-[42vmax] max-h-[420px] max-w-[420px]" />
    </div>
  )
}

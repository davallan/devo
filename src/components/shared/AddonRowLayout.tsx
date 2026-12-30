import type React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface AddonRowLayoutProps {
  icon: React.ReactNode
  active?: boolean
  title: string
  badge?: React.ReactNode
  description: React.ReactNode
  action?: React.ReactNode
  showHeader?: boolean
  progress?: {
    label: string
    percent?: number | null
  } | null
  error?: string | null
  footer?: React.ReactNode
  children?: React.ReactNode
  className?: string
}

/**
 * Unified, calm layout for device add-on rows in Settings → Add-ons and inline setup cards.
 * Keeps each add-on's distinct icon, concise description, and single right-aligned control
 * cleanly separated from quiet maintenance actions (refresh / remove / preview).
 */
export function AddonRowLayout({
  icon,
  active = false,
  title,
  badge,
  description,
  action,
  showHeader = true,
  progress,
  error,
  footer,
  children,
  className,
}: AddonRowLayoutProps) {
  return (
    <div className={cn('space-y-2.5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {showHeader && (
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors',
                active
                  ? 'bg-primary/12 text-primary'
                  : 'bg-muted/75 text-muted-foreground',
              )}
            >
              {icon}
            </span>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            {showHeader && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-medium leading-snug text-foreground">{title}</span>
                {badge}
              </div>
            )}
            <div className="text-xs leading-relaxed text-muted-foreground">{description}</div>
          </div>
        </div>

        {action && <div className="shrink-0 pt-0.5">{action}</div>}
      </div>

      {progress && (
        <div className={cn('space-y-1.5', showHeader && 'sm:pl-12')}>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex min-w-0 items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
              <span className="truncate">{progress.label}</span>
            </span>
            {typeof progress.percent === 'number' && (
              <span className="shrink-0 tabular-nums font-medium text-foreground">
                {progress.percent}%
              </span>
            )}
          </div>
          {progress.percent !== undefined && (
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  'h-full rounded-full bg-primary transition-[width] duration-200',
                  progress.percent === null && 'w-1/3 animate-pulse',
                )}
                style={
                  typeof progress.percent === 'number'
                    ? { width: `${progress.percent}%` }
                    : undefined
                }
              />
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className={cn('text-xs text-destructive', showHeader && 'sm:pl-12')}>
          {error}
        </p>
      )}

      {footer && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-0.5',
            showHeader && 'sm:pl-12',
          )}
        >
          {footer}
        </div>
      )}

      {children && <div className={cn(showHeader && 'sm:pl-12')}>{children}</div>}
    </div>
  )
}

import type React from 'react'
import { cn } from '@/lib/utils'

export interface CardFooterActionItem {
  id: string
  label: string
  eyebrow?: React.ReactNode
  ariaLabel?: string
  leadingIcon?: React.ReactNode
  trailingIcon?: React.ReactNode
  align?: 'start' | 'end'
  emphasis?: 'default' | 'primary'
  disabled?: boolean
  onClick: () => void
}

interface CardFooterActionsProps {
  actions: readonly CardFooterActionItem[]
  className?: string
}

/**
 * Shared edge-to-edge clickable footer blocks rendered flush at the bottom of a Card.
 * Supports one full-width action or two side-by-side actions aligned to the card edges.
 */
export function CardFooterActions({ actions, className }: CardFooterActionsProps) {
  if (actions.length === 0) return null

  const isSplit = actions.length > 1

  return (
    <div
      className={cn(
        'grid border-t border-border',
        isSplit ? 'grid-cols-2 divide-x divide-border' : 'grid-cols-1',
        className,
      )}
    >
      {actions.map((action, index) => {
        const align = action.align ?? (isSplit && index === 0 ? 'start' : 'end')
        const isPrimary = action.emphasis === 'primary'
        const isStart = align === 'start'

        const edgePaddingClass = !isSplit
          ? 'px-4 sm:px-7'
          : index === 0
            ? 'pl-4 pr-3 sm:pl-7 sm:pr-5'
            : 'pl-3 pr-4 sm:pl-5 sm:pr-7'

        const cornerClass = !isSplit
          ? 'sm:rounded-b-xl'
          : index === 0
            ? 'sm:rounded-bl-xl'
            : index === actions.length - 1
              ? 'sm:rounded-br-xl'
              : undefined

        return (
          <button
            key={action.id}
            type="button"
            disabled={action.disabled}
            aria-label={action.ariaLabel}
            onClick={action.onClick}
            className={cn(
              'group flex min-h-14 w-full min-w-0 cursor-pointer items-center gap-2.5 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 sm:min-h-15 sm:py-4',
              edgePaddingClass,
              cornerClass,
              isStart ? 'justify-start text-left' : 'justify-end text-right',
              isPrimary
                ? 'bg-primary/[0.04] text-primary active:bg-primary/[0.14] sm:hover:bg-primary/[0.09]'
                : 'text-foreground active:bg-accent/80 sm:hover:bg-accent/55',
            )}
          >
            {action.leadingIcon && (
              <span
                aria-hidden="true"
                className={cn(
                  'shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  isPrimary
                    ? 'text-primary'
                    : 'text-muted-foreground sm:group-hover:text-foreground',
                  isStart && 'sm:group-hover:-translate-x-0.5',
                )}
              >
                {action.leadingIcon}
              </span>
            )}

            <span className="flex min-w-0 flex-col">
              {action.eyebrow && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider leading-tight',
                    isStart ? 'justify-start' : 'justify-end',
                    isPrimary ? 'text-primary/80' : 'text-muted-foreground',
                  )}
                >
                  {action.eyebrow}
                </span>
              )}
              <span className="truncate text-sm font-medium leading-snug">{action.label}</span>
            </span>

            {action.trailingIcon && (
              <span
                aria-hidden="true"
                className={cn(
                  'shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  isPrimary
                    ? 'text-primary'
                    : 'text-muted-foreground sm:group-hover:text-foreground',
                  !isStart && 'sm:group-hover:translate-x-0.5',
                )}
              >
                {action.trailingIcon}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

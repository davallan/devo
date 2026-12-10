import type React from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface ButtonGroupOption<T extends string | number> {
  value: T
  label: React.ReactNode
  icon?: React.ComponentType<{ className?: string }>
  ariaLabel?: string
}

interface ButtonGroupProps<T extends string | number> {
  options: ReadonlyArray<ButtonGroupOption<T>>
  value: T
  onChange: (value: T) => void
  columns?: 2 | 3 | 4
  size?: ButtonProps['size']
  label?: string
  className?: string
}

const COLUMN_CLASSES: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
}

export function ButtonGroup<T extends string | number>({
  options,
  value,
  onChange,
  columns,
  size = 'sm',
  label,
  className,
}: ButtonGroupProps<T>) {
  const resolvedColumns: 2 | 3 | 4 =
    columns ?? (options.length <= 2 ? 2 : options.length === 3 ? 3 : 4)
  const radiusClass =
    size === 'sm'
      ? '[&>*:first-child]:rounded-l-md [&>*:last-child]:rounded-r-md'
      : '[&>*:first-child]:rounded-l-lg [&>*:last-child]:rounded-r-lg'

  const group = (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'grid gap-0 shadow-xs',
        size === 'sm' ? 'rounded-md' : 'rounded-lg',
        COLUMN_CLASSES[resolvedColumns],
        '[&>*]:rounded-none [&>*]:shadow-none [&>*:not(:first-child)]:-ml-px',
        radiusClass,
        className,
      )}
    >
      {options.map((option) => {
        const selected = value === option.value
        const Icon = option.icon
        return (
          <Button
            key={option.value}
            type="button"
            variant={selected ? 'default' : 'outline'}
            size={size}
            aria-pressed={selected}
            aria-label={option.ariaLabel}
            className={cn('relative focus-visible:z-10', selected && 'z-10')}
            onClick={() => {
              hapticTap()
              onChange(option.value)
            }}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {option.label}
          </Button>
        )
      })}
    </div>
  )

  if (!label) return group

  return (
    <div className="space-y-2.5">
      <span className="block text-sm font-medium leading-none">{label}</span>
      {group}
    </div>
  )
}

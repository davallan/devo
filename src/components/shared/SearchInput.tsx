import * as React from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  value: string
  onValueChange: (value: string) => void
  onClear?: () => void
  clearLabel?: string
  leadingIcon?: React.ReactNode
  containerClassName?: string
}

/**
 * Standardized mobile-first search input with >=16px mobile font size (prevents iOS auto-zoom),
 * search keyboard hints, autofill suppression, and a comfortable clear button.
 */
export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      value,
      onValueChange,
      onClear,
      clearLabel = 'Clear search',
      leadingIcon,
      containerClassName,
      className,
      ...props
    },
    ref,
  ) => {
    const handleClear = () => {
      hapticTap()
      if (onClear) {
        onClear()
      } else {
        onValueChange('')
      }
    }

    return (
      <div className={cn('relative', containerClassName)}>
        {leadingIcon ?? (
          <Search
            className="pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
        )}
        <Input
          ref={ref}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          data-form-type="other"
          data-lpignore="true"
          data-1p-ignore="true"
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          className={cn(
            'pr-10 pl-9 text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
            className,
          )}
          {...props}
        />
        {value.length > 0 && (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={handleClear}
            className="absolute top-1/2 right-1.5 z-10 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    )
  },
)
SearchInput.displayName = 'SearchInput'

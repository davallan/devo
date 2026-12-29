import type React from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface DateNavigatorProps {
  dateKey: string
  title?: React.ReactNode
  subtitle: React.ReactNode
  canGoPrev?: boolean
  canGoNext?: boolean
  showJumpToToday?: boolean
  onJumpToToday?: () => void
  onOpenCalendar?: () => void
  onShiftDay: (delta: number) => void
}

export function DateNavigator({
  dateKey,
  title,
  subtitle,
  canGoPrev = true,
  canGoNext = true,
  showJumpToToday = false,
  onJumpToToday,
  onOpenCalendar,
  onShiftDay,
}: DateNavigatorProps) {
  const heading = title ?? formatDisplayDate(parseDateKey(dateKey))

  return (
    <div className="flex items-center justify-between gap-2">
      {canGoPrev ? (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            hapticTap()
            onShiftDay(-1)
          }}
          aria-label="Previous day"
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>
      ) : (
        <span className="h-9 w-9 shrink-0" aria-hidden="true" />
      )}

      <div className="flex flex-col items-center gap-0.5 text-center">
        <h1 className="font-serif text-xl font-semibold leading-tight tracking-tight">{heading}</h1>
        {onOpenCalendar ? (
          <button
            type="button"
            onClick={() => {
              hapticTap()
              onOpenCalendar()
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{subtitle}</span>
            <span className="sr-only"> — open calendar</span>
            <Calendar className="h-3 w-3 opacity-70" aria-hidden="true" />
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">{subtitle}</span>
        )}
        {showJumpToToday && onJumpToToday && (
          <button
            type="button"
            onClick={() => {
              hapticTap()
              onJumpToToday()
            }}
            className="mt-0.5 cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Jump to Today
          </button>
        )}
      </div>

      {canGoNext ? (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            hapticTap()
            onShiftDay(1)
          }}
          aria-label="Next day"
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      ) : (
        <span className="h-9 w-9 shrink-0" aria-hidden="true" />
      )}
    </div>
  )
}

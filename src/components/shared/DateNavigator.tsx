import type React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface DateNavigatorProps {
  dateKey: string
  title?: React.ReactNode
  subtitle: React.ReactNode
  canGoPrev?: boolean
  canGoNext?: boolean
  onShiftDay: (delta: number) => void
}

export function DateNavigator({
  dateKey,
  title,
  subtitle,
  canGoPrev = true,
  canGoNext = true,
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
        <span className="text-xs text-muted-foreground">{subtitle}</span>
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

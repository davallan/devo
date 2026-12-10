import type React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDisplayDate, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'

interface DateNavigatorProps {
  dateKey: string
  isToday: boolean
  subtitle: React.ReactNode
  onShiftDay: (delta: number) => void
  onGoToToday: () => void
}

export function DateNavigator({
  dateKey,
  isToday,
  subtitle,
  onShiftDay,
  onGoToToday,
}: DateNavigatorProps) {
  const formattedDate = formatDisplayDate(parseDateKey(dateKey))

  return (
    <div className="flex items-center justify-between gap-2">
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

      <div className="flex flex-col items-center text-center">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{formattedDate}</span>
          {!isToday && (
            <button
              type="button"
              onClick={() => {
                hapticTap()
                onGoToToday()
              }}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Back to Today
            </button>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{subtitle}</span>
      </div>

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
    </div>
  )
}

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateKey, parseDateKey } from '@/lib/date'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface ReflectionCalendarDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedDateKey: string
  todayKey: string
  maxDateKey?: string
  filledDateKeys: ReadonlySet<string>
  showReflectionIndicators?: boolean
  onSelectDate: (dateKey: string) => void
}

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const

function CalendarMonthView({
  selectedDateKey,
  todayKey,
  maxDateKey,
  filledDateKeys,
  showReflectionIndicators = true,
  onSelectDate,
  onClose,
}: Omit<ReflectionCalendarDialogProps, 'open' | 'onOpenChange'> & {
  onClose: () => void
}) {
  const effectiveMaxKey = maxDateKey ?? todayKey
  const initialDate = parseDateKey(selectedDateKey)
  const todayDate = parseDateKey(todayKey)
  const maxDate = parseDateKey(effectiveMaxKey)
  const todayYear = todayDate.getFullYear()
  const todayMonth = todayDate.getMonth()
  const maxYear = maxDate.getFullYear()
  const maxMonth = maxDate.getMonth()

  const [viewMonth, setViewMonth] = useState({
    year: initialDate.getFullYear(),
    month: initialDate.getMonth(),
  })

  const isCurrentOrFutureMonth =
    viewMonth.year > maxYear || (viewMonth.year === maxYear && viewMonth.month >= maxMonth)

  const monthTitle = new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })

  const firstWeekday = new Date(viewMonth.year, viewMonth.month, 1).getDay()
  const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate()

  const shiftMonth = (delta: number) => {
    hapticTap()
    const next = new Date(viewMonth.year, viewMonth.month + delta, 1)
    setViewMonth({ year: next.getFullYear(), month: next.getMonth() })
  }

  const handlePickDate = (dateKey: string) => {
    hapticTap()
    onSelectDate(dateKey)
    onClose()
  }

  const showJumpToToday =
    selectedDateKey !== todayKey ||
    viewMonth.year !== todayYear ||
    viewMonth.month !== todayMonth

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <span className="font-serif text-base font-semibold">{monthTitle}</span>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={isCurrentOrFutureMonth}
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_LABELS.map((day) => (
          <div
            key={day}
            className="pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
          >
            {day}
          </div>
        ))}

        {Array.from({ length: firstWeekday }, (_, idx) => (
          <div key={`empty-${idx}`} aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }, (_, idx) => {
          const dayNum = idx + 1
          const cellDate = new Date(viewMonth.year, viewMonth.month, dayNum)
          const cellKey = formatDateKey(cellDate)
          const isFuture = cellKey > effectiveMaxKey
          const isSelected = cellKey === selectedDateKey
          const isToday = cellKey === todayKey
          const isFilled = filledDateKeys.has(cellKey)
          const formattedLabel = cellDate.toLocaleDateString(undefined, {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })

          return (
            <button
              key={cellKey}
              type="button"
              disabled={isFuture}
              onClick={() => handlePickDate(cellKey)}
              aria-label={isFilled ? `${formattedLabel}, has reflection` : formattedLabel}
              aria-current={isToday ? 'date' : undefined}
              aria-pressed={isSelected}
              className={cn(
                'relative flex h-10 flex-col items-center justify-center rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isFuture
                  ? 'pointer-events-none opacity-30'
                  : isSelected
                    ? 'cursor-pointer bg-primary font-semibold text-primary-foreground'
                    : isFilled
                      ? 'cursor-pointer bg-primary/15 font-semibold text-primary hover:bg-primary/25'
                      : 'cursor-pointer text-foreground hover:bg-accent',
                !isSelected && isToday && 'ring-1 ring-primary/50',
              )}
            >
              <span className="leading-none tabular-nums">{dayNum}</span>
              {isFilled && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-1 h-1 w-1 rounded-full',
                    isSelected ? 'bg-primary-foreground' : 'bg-primary',
                  )}
                />
              )}
            </button>
          )
        })}
      </div>

      {(showReflectionIndicators || showJumpToToday) && (
        <div
          className={cn(
            'flex items-center gap-2 border-t pt-3 text-xs',
            showReflectionIndicators ? 'justify-between' : 'justify-end',
          )}
        >
          {showReflectionIndicators && (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              <span>Has reflection</span>
            </span>
          )}

          {showJumpToToday && (
            <button
              type="button"
              onClick={() => handlePickDate(todayKey)}
              className="cursor-pointer rounded-md px-2.5 py-1.5 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Jump to Today
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function ReflectionCalendarDialog({
  open,
  onOpenChange,
  selectedDateKey,
  todayKey,
  maxDateKey,
  filledDateKeys,
  showReflectionIndicators = true,
  onSelectDate,
}: ReflectionCalendarDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-5">
        <DialogHeader>
          <DialogTitle>Jump to Date</DialogTitle>
          <DialogDescription>
            {showReflectionIndicators
              ? 'Dates with reflections are highlighted. Select any day to view its reading and reflection.'
              : 'Select any day to view its daily reading.'}
          </DialogDescription>
        </DialogHeader>

        <CalendarMonthView
          key={open ? selectedDateKey : 'closed'}
          selectedDateKey={selectedDateKey}
          todayKey={todayKey}
          maxDateKey={maxDateKey}
          filledDateKeys={filledDateKeys}
          showReflectionIndicators={showReflectionIndicators}
          onSelectDate={onSelectDate}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

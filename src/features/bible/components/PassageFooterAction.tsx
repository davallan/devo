import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useActiveDate } from '@/contexts/active-date-context'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageFooterActionProps {
  nextPassage: DailyReading['passages'][number] | null
  isCurrentDone: boolean
  onNextPassage: () => void
  onCompleteToday: () => void
}

/** Renders the next-passage, complete-reading, or post-completion Reflect action footer. */
export function PassageFooterAction({
  nextPassage,
  isCurrentDone,
  onNextPassage,
  onCompleteToday,
}: PassageFooterActionProps) {
  const navigate = useNavigate()
  const { activeDateKey } = useActiveDate()
  const todayKey = useTodayDateKey()
  const isToday = activeDateKey === todayKey
  const showCompletedState = !nextPassage && isCurrentDone

  return (
    <div
      className={cn(
        'mt-6 flex flex-wrap items-center gap-3 border-t pt-4',
        showCompletedState ? 'justify-between' : 'justify-end',
      )}
    >
      {nextPassage ? (
        <Button onClick={onNextPassage}>
          <span>Next: {nextPassage.reference}</span>
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : isCurrentDone ? (
        <>
          <div className="flex items-center gap-1.5 text-sm font-medium text-primary">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{isToday ? 'Today’s reading complete' : 'Reading complete'}</span>
          </div>
          <Button
            onClick={() => {
              hapticTap()
              void navigate({
                to: '/reflect',
                search: isToday ? {} : { date: activeDateKey },
              })
            }}
          >
            <span>Reflect</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </>
      ) : (
        <Button onClick={onCompleteToday}>
          <CheckCircle2 className="h-4 w-4" />
          {isToday ? 'Complete Today’s Reading' : 'Complete Reading'}
        </Button>
      )}
    </div>
  )
}

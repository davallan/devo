import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, BookMarked, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'
import { cn } from '@/lib/utils'

interface PassageFooterActionProps {
  dateKey: string
  nextPassage: DailyReading['passages'][number] | null
  isCurrentDone: boolean
  isPublicMode?: boolean
  onNextPassage: () => void
  onCompleteToday: () => void
}

/** Renders the next-passage, complete-reading, or post-completion Reflect action footer. */
export function PassageFooterAction({
  dateKey,
  nextPassage,
  isCurrentDone,
  isPublicMode = false,
  onNextPassage,
  onCompleteToday,
}: PassageFooterActionProps) {
  const navigate = useNavigate()
  const todayKey = useTodayDateKey()
  const isToday = dateKey === todayKey
  const showCompletedState = !isPublicMode && !nextPassage && isCurrentDone

  return (
    <div
      className={cn(
        'mt-6 flex items-center gap-2 border-t pt-4',
        showCompletedState ? 'justify-between' : 'justify-end',
      )}
    >
      {nextPassage ? (
        <Button onClick={onNextPassage}>
          <span>Next: {nextPassage.reference}</span>
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : isPublicMode ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            hapticTap()
            void navigate({ to: '/bible' })
          }}
        >
          <BookMarked className="h-4 w-4" />
          <span>Open Bible</span>
        </Button>
      ) : isCurrentDone ? (
        <>
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Complete</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                hapticTap()
                void navigate({ to: '/bible' })
              }}
            >
              <BookMarked className="h-4 w-4" />
              <span>Bible</span>
            </Button>
            <Button
              onClick={() => {
                hapticTap()
                void navigate({
                  to: '/reflect',
                  search: isToday ? {} : { date: dateKey },
                })
              }}
            >
              <span>Reflect</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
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

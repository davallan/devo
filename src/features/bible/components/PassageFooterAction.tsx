import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DailyReading } from '@/features/bible/data/readingPlan'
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
            <span>Today’s reading complete</span>
          </div>
          <Button
            onClick={() => {
              hapticTap()
              void navigate({ to: '/reflect' })
            }}
          >
            <span>Reflect</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </>
      ) : (
        <Button onClick={onCompleteToday}>
          <CheckCircle2 className="h-4 w-4" />
          Complete Today’s Reading
        </Button>
      )}
    </div>
  )
}

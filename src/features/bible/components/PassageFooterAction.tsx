import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, BookMarked, CheckCircle2 } from 'lucide-react'
import {
  CardFooterActions,
  type CardFooterActionItem,
} from '@/components/shared/CardFooterActions'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import { useTodayDateKey } from '@/hooks/useTodayDateKey'
import { hapticTap } from '@/lib/haptics'

interface PassageFooterActionProps {
  dateKey: string
  prevPassage?: DailyReading['passages'][number] | null
  nextPassage: DailyReading['passages'][number] | null
  isCurrentDone: boolean
  isPublicMode?: boolean
  onPrevPassage?: () => void
  onNextPassage: () => void
  onCompleteToday: () => void
}

/** Renders edge-to-edge clickable footer blocks for daily reading navigation and completion. */
export function PassageFooterAction({
  dateKey,
  prevPassage = null,
  nextPassage,
  isCurrentDone,
  isPublicMode = false,
  onPrevPassage,
  onNextPassage,
  onCompleteToday,
}: PassageFooterActionProps) {
  const navigate = useNavigate()
  const todayKey = useTodayDateKey()
  const isToday = dateKey === todayKey

  const actions: CardFooterActionItem[] = []

  if (!isPublicMode && !nextPassage && isCurrentDone) {
    actions.push(
      {
        id: 'open-bible',
        eyebrow: 'Explore',
        label: 'Open Bible',
        leadingIcon: <BookMarked className="h-4 w-4" />,
        align: 'start',
        onClick: () => {
          hapticTap()
          void navigate({ to: '/bible' })
        },
      },
      {
        id: 'reflect',
        eyebrow: (
          <>
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>Complete</span>
          </>
        ),
        label: 'Reflect',
        trailingIcon: <ArrowRight className="h-4 w-4" />,
        align: 'end',
        emphasis: 'primary',
        onClick: () => {
          hapticTap()
          void navigate({
            to: '/reflect',
            search: isToday ? {} : { date: dateKey },
          })
        },
      },
    )
  } else {
    if (prevPassage && onPrevPassage) {
      actions.push({
        id: `prev-${prevPassage.id}`,
        eyebrow: 'Previous',
        label: prevPassage.reference,
        leadingIcon: <ArrowLeft className="h-4 w-4" />,
        align: 'start',
        onClick: onPrevPassage,
      })
    }

    if (nextPassage) {
      actions.push({
        id: `next-${nextPassage.id}`,
        eyebrow: 'Next',
        label: nextPassage.reference,
        trailingIcon: <ArrowRight className="h-4 w-4" />,
        align: 'end',
        emphasis: 'primary',
        onClick: onNextPassage,
      })
    } else if (isPublicMode) {
      actions.push({
        id: 'open-bible',
        eyebrow: 'Continue',
        label: 'Open Bible',
        trailingIcon: <BookMarked className="h-4 w-4" />,
        align: 'end',
        emphasis: 'primary',
        onClick: () => {
          hapticTap()
          void navigate({ to: '/bible' })
        },
      })
    } else {
      actions.push({
        id: 'complete-reading',
        eyebrow: 'Finish',
        label: isToday ? 'Complete Today’s Reading' : 'Complete Reading',
        trailingIcon: <CheckCircle2 className="h-4 w-4" />,
        align: 'end',
        emphasis: 'primary',
        onClick: onCompleteToday,
      })
    }
  }

  return <CardFooterActions actions={actions} />
}

import type React from 'react'
import { useMemo, useState } from 'react'
import { CheckCircle2, Moon, Sun } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { SegmentedControl, type SegmentedControlOption } from '@/components/ui/segmented-control'
import type { ReadingSettings } from '@/contexts/preferences-context'
import { PassageFooterAction } from '@/features/bible/components/PassageFooterAction'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import {
  splitDevotionalSentences,
  type SpurgeonDayDevotional,
} from '@/features/bible/hooks/useSpurgeonDevotional'
import { cn } from '@/lib/utils'

export type DevotionalTime = 'am' | 'pm'

interface DevotionalCardProps {
  dateKey: string
  devotional: SpurgeonDayDevotional | undefined
  loading: boolean
  isCurrentDone: boolean
  prevPassage?: DailyReading['passages'][number] | null
  nextPassage: DailyReading['passages'][number] | null
  readingSettings: ReadingSettings
  selectable?: boolean
  isPublicMode?: boolean
  timeOfDay?: DevotionalTime
  onTimeOfDayChange?: (next: DevotionalTime) => void
  passageContainerRef?: React.RefObject<HTMLDivElement | null>
  onMouseMove?: React.MouseEventHandler<HTMLDivElement>
  onMouseLeave?: React.MouseEventHandler<HTMLDivElement>
  onClick?: React.MouseEventHandler<HTMLDivElement>
  onPrevPassage?: () => void
  onNextPassage: () => void
  onCompleteToday: () => void
}

const TIME_OPTIONS: ReadonlyArray<SegmentedControlOption<DevotionalTime>> = [
  { value: 'am', label: 'Morning', icon: Sun },
  { value: 'pm', label: 'Evening', icon: Moon },
]

export function DevotionalCard({
  dateKey,
  devotional,
  loading,
  isCurrentDone,
  prevPassage = null,
  nextPassage,
  readingSettings,
  selectable = true,
  isPublicMode = false,
  timeOfDay: controlledTimeOfDay,
  onTimeOfDayChange,
  passageContainerRef,
  onMouseMove,
  onMouseLeave,
  onClick,
  onPrevPassage,
  onNextPassage,
  onCompleteToday,
}: DevotionalCardProps) {
  const [uncontrolledTimeOfDay, setUncontrolledTimeOfDay] = useState<DevotionalTime>(() =>
    new Date().getHours() >= 12 ? 'pm' : 'am',
  )
  const timeOfDay = controlledTimeOfDay ?? uncontrolledTimeOfDay
  const setTimeOfDay = (next: DevotionalTime) => {
    setUncontrolledTimeOfDay(next)
    onTimeOfDayChange?.(next)
  }
  const reading = timeOfDay === 'am' ? devotional?.am : devotional?.pm
  const devoRef = `Spurgeon, Morning & Evening (${timeOfDay === 'am' ? 'Morning' : 'Evening'})`

  const paragraphSentences = useMemo(() => {
    if (!reading) return []
    let nextIndex = 1
    return reading.paragraphs.map((paragraph) =>
      splitDevotionalSentences(paragraph).map((sentence) => ({
        index: nextIndex++,
        text: sentence,
      })),
    )
  }, [reading])

  return (
    <Card className="-mx-3 rounded-none border-x-0 shadow-none sm:mx-0 sm:rounded-xl sm:border-x sm:shadow-xs">
      <CardContent className="px-4 py-5 sm:p-7">
        {loading ? (
          <LoadingSpinner label="Loading Morning & Evening…" className="py-16" />
        ) : !reading ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Devotional reading unavailable for this date.
          </p>
        ) : (
          <div>
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="font-serif text-xl font-semibold">Morning &amp; Evening</h2>
                <p className="text-xs text-muted-foreground">Charles Spurgeon</p>
              </div>
              {isCurrentDone && (
                <Badge variant="secondary" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                  Read
                </Badge>
              )}
            </div>

            <div className="mb-5">
              <SegmentedControl
                options={TIME_OPTIONS}
                value={timeOfDay}
                onChange={setTimeOfDay}
                ariaLabel="Devotional time of day"
              />
            </div>

            <div
              key={`${dateKey}-${timeOfDay}`}
              ref={passageContainerRef}
              onMouseMove={selectable ? onMouseMove : undefined}
              onMouseLeave={selectable ? onMouseLeave : undefined}
              onClick={selectable ? onClick : undefined}
              className={cn(
                'bible-passage',
                selectable && 'bible-passage-selectable',
                `bible-font-${readingSettings.fontFamily}`,
                `bible-size-${readingSettings.fontSize}`,
                `bible-spacing-${readingSettings.lineSpacing}`,
              )}
            >
              <blockquote className="mb-5 border-l-2 border-primary/50 pl-3.5 font-reading italic text-foreground">
                <span data-devo-sentence={0} data-devo-ref={devoRef}>
                  {reading.keyverse}
                </span>
              </blockquote>

              {paragraphSentences.map((sentences, pIdx) => (
                <p key={pIdx}>
                  {sentences.map((sentence) => (
                    <span
                      key={sentence.index}
                      data-devo-sentence={sentence.index}
                      data-devo-ref={devoRef}
                    >
                      {sentence.text}
                    </span>
                  ))}
                </p>
              ))}
            </div>
          </div>
        )}
      </CardContent>
      {!loading && reading && (
        <PassageFooterAction
          dateKey={dateKey}
          prevPassage={prevPassage}
          nextPassage={nextPassage}
          isCurrentDone={isCurrentDone}
          isPublicMode={isPublicMode}
          onPrevPassage={onPrevPassage}
          onNextPassage={onNextPassage}
          onCompleteToday={onCompleteToday}
        />
      )}
    </Card>
  )
}

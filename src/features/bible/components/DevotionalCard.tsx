import { useState } from 'react'
import { ArrowRight, CheckCircle2, Moon, Sun } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ButtonGroup, type ButtonGroupOption } from '@/components/ui/button-group'
import { Card, CardContent } from '@/components/ui/card'
import type { ReadingSettings } from '@/contexts/preferences-context'
import type { DailyReading } from '@/features/bible/data/readingPlan'
import type { SpurgeonDayDevotional } from '@/features/bible/hooks/useSpurgeonDevotional'
import { cn } from '@/lib/utils'

interface DevotionalCardProps {
  devotional: SpurgeonDayDevotional | undefined
  loading: boolean
  isCurrentDone: boolean
  nextPassage: DailyReading['passages'][number] | null
  readingSettings: ReadingSettings
  onNextPassage: () => void
  onCompleteToday: () => void
}

type DevotionalTime = 'am' | 'pm'

const TIME_OPTIONS: ReadonlyArray<ButtonGroupOption<DevotionalTime>> = [
  { value: 'am', label: 'Morning', icon: Sun },
  { value: 'pm', label: 'Evening', icon: Moon },
]

export function DevotionalCard({
  devotional,
  loading,
  isCurrentDone,
  nextPassage,
  readingSettings,
  onNextPassage,
  onCompleteToday,
}: DevotionalCardProps) {
  const [timeOfDay, setTimeOfDay] = useState<DevotionalTime>(() =>
    new Date().getHours() >= 12 ? 'pm' : 'am',
  )
  const reading = timeOfDay === 'am' ? devotional?.am : devotional?.pm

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
              <ButtonGroup
                options={TIME_OPTIONS}
                value={timeOfDay}
                onChange={setTimeOfDay}
                columns={2}
              />
            </div>

            <div
              className={cn(
                'esv-passage',
                `esv-font-${readingSettings.fontFamily}`,
                `esv-size-${readingSettings.fontSize}`,
                `esv-spacing-${readingSettings.lineSpacing}`,
              )}
            >
              <blockquote className="mb-5 border-l-2 border-primary/50 pl-3.5 font-reading italic text-foreground/90">
                {reading.keyverse}
              </blockquote>

              {reading.paragraphs.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-6 flex justify-end border-t pt-4">
              {nextPassage ? (
                <Button onClick={onNextPassage}>
                  <span>Next: {nextPassage.reference}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  variant={isCurrentDone ? 'outline' : 'default'}
                  disabled={isCurrentDone}
                  onClick={onCompleteToday}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isCurrentDone ? 'Today’s Reading Complete' : 'Complete Today’s Reading'}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

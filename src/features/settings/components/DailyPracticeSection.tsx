import { CheckCircle2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ButtonGroup, type ButtonGroupOption } from '@/components/ui/button-group'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TIMER_GOAL_OPTIONS, usePreferences } from '@/contexts/preferences-context'
import { useTimers } from '@/contexts/timers-context'
import { hapticSuccess } from '@/lib/haptics'
import { cn } from '@/lib/utils'

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

const GOAL_OPTIONS: ReadonlyArray<ButtonGroupOption<number>> = TIMER_GOAL_OPTIONS.map((mins) => ({
  value: mins,
  label: `${mins} min`,
}))

const TIMER_LABELS = [
  { id: 'read', label: 'Read' },
  { id: 'reflect', label: 'Reflect' },
  { id: 'pray', label: 'Pray' },
] as const

export function DailyPracticeSection() {
  const { timerGoalMinutes, setTimerGoalMinutes } = usePreferences()
  const { timers, goalSeconds, resetTodayTimers } = useTimers()

  return (
    <Card>
      <CardHeader className="pb-6">
        <CardTitle className="text-base">Daily Practice</CardTitle>
        <CardDescription>Configure your daily goal length and track tab timers.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ButtonGroup
          label="Daily Goal Length"
          options={GOAL_OPTIONS}
          value={timerGoalMinutes}
          onChange={(mins) => void setTimerGoalMinutes(mins)}
          columns={4}
        />

        <div className="grid grid-cols-3 gap-2 text-center">
          {TIMER_LABELS.map(({ id, label }) => {
            const isMet = timers[id] >= goalSeconds
            const displayedSeconds = Math.min(timers[id], goalSeconds)
            return (
              <div
                key={id}
                className={cn(
                  'space-y-0.5 rounded-lg border px-2 py-2.5 transition-colors',
                  isMet && 'border-primary/50 bg-primary/5',
                )}
              >
                <div className="flex items-center justify-center gap-1">
                  <p className={cn('text-[11px]', isMet ? 'font-medium text-primary' : 'text-muted-foreground')}>
                    {label}
                  </p>
                  {isMet && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-label={`${label} goal met`} />
                  )}
                </div>
                <p className="text-xs font-medium tabular-nums">
                  {formatTimer(displayedSeconds)} / {formatTimer(goalSeconds)}
                </p>
              </div>
            )
          })}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              hapticSuccess()
              void resetTodayTimers()
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Today’s Timers
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
